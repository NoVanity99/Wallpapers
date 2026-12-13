package io.github.novanity99.wallpaperselector.car

import android.app.WallpaperManager
import android.content.Intent
import android.graphics.Bitmap
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarIcon
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.model.ItemList
import androidx.car.app.model.Template
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.lifecycleScope
import io.github.novanity99.wallpaperselector.App
import io.github.novanity99.wallpaperselector.R
import io.github.novanity99.wallpaperselector.data.CATEGORIES
import io.github.novanity99.wallpaperselector.data.WallpaperItem
import kotlinx.coroutines.launch

/**
 * The Android Auto side of the app: pick a wallpaper from the car screen and the phone's
 * home and lock screen switch to it.
 *
 * Android Auto only offers fixed templates, so this is a grid of groups and then a grid of
 * wallpapers. It cannot change the background of the car screen itself; Android has no way
 * for apps to do that.
 */
class WallpaperCarService : CarAppService() {
    // This app is installed by hand, not through a store, so any car host may connect to it.
    override fun createHostValidator(): HostValidator = HostValidator.ALLOW_ALL_HOSTS_VALIDATOR

    override fun onCreateSession(): Session = object : Session() {
        override fun onCreateScreen(intent: Intent): Screen = GroupsScreen(carContext)
    }
}

internal const val FAVORITES = "Favourites"
/** Android Auto allows five screens in a row; one is the list of groups. */
private const val MAX_PAGES = 4

private val CarContext.app get() = applicationContext as App

/** How many tiles the car allows on one screen (it differs between cars); 6 is what every car allows. */
private fun CarContext.gridLimit(): Int = runCatching {
    if (carAppApiLevel >= 2) getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_GRID) else 6
}.getOrDefault(6).coerceAtLeast(1)

/** Square, small: pictures travel to the car screen through a size-limited channel. */
private fun Bitmap.carIcon(): CarIcon {
    val side = minOf(width, height)
    val square = Bitmap.createBitmap(this, (width - side) / 2, (height - side) / 2, side, side)
    return CarIcon.Builder(IconCompat.createWithBitmap(Bitmap.createScaledBitmap(square, 128, 128, true))).build()
}

/** Switches the phone to [item] and says so on the car screen. */
private fun CarContext.use(item: WallpaperItem) {
    app.settings.rotateTo(item.entry.id)
    val active = WallpaperManager.getInstance(this).wallpaperInfo?.packageName == packageName
    CarToast.makeText(
        this,
        if (active) "Wallpaper changed to ${item.entry.name}"
        else "${item.entry.name} picked. On the phone, set Wallpaper Selector as your wallpaper once to see it.",
        CarToast.LENGTH_LONG,
    ).show()
}

/** First screen: favourites, one tile per category, and a random pick. */
internal class GroupsScreen(carContext: CarContext) : Screen(carContext) {
    private val icons = HashMap<String, CarIcon>()
    private var loaded = false

    init {
        lifecycleScope.launch {
            val app = carContext.app
            val all = app.repository.items.value.filter { it.available }
            val favorites = app.settings.read().favorites
            // Each tile shows one wallpaper of its group.
            (CATEGORIES.map { c -> c to all.firstOrNull { it.entry.category == c } } +
                (FAVORITES to all.firstOrNull { it.entry.id in favorites })).forEach { (name, item) ->
                item?.let { app.repository.loadThumbnail(it.entry) }?.let { icons[name] = it.carIcon() }
            }
            loaded = true
            invalidate()
        }
    }

    override fun onGetTemplate(): Template {
        val builder = GridTemplate.Builder().setTitle("Wallpaper Selector").setHeaderAction(Action.APP_ICON)
        if (!loaded) return builder.setLoading(true).build()
        val app = carContext.app
        val all = app.repository.items.value.filter { it.available }
        val fallback = CarIcon.Builder(IconCompat.createWithResource(carContext, R.drawable.ic_launcher_foreground)).build()
        val list = ItemList.Builder()
        val groups = (listOf(FAVORITES) + CATEGORIES).take(carContext.gridLimit())
        for (name in groups) {
            val count = all.count { if (name == FAVORITES) it.entry.id in app.settings.read().favorites else it.entry.category == name }
            list.addItem(
                GridItem.Builder()
                    .setTitle(name)
                    .setText(if (count == 1) "1 wallpaper" else "$count wallpapers")
                    .setImage(icons[name] ?: fallback, GridItem.IMAGE_TYPE_LARGE)
                    .setOnClickListener {
                        if (count == 0) CarToast.makeText(carContext, "No favourites yet. Add some in the phone app with the heart button.", CarToast.LENGTH_LONG).show()
                        else screenManager.push(WallpapersScreen(carContext, name))
                    }
                    .build(),
            )
        }
        return builder
            .setSingleList(list.build())
            .setActionStrip(
                ActionStrip.Builder().addAction(
                    Action.Builder().setTitle("Surprise me").setOnClickListener { all.randomOrNull()?.let(carContext::use) }.build(),
                ).build(),
            )
            .build()
    }
}

/** Second screen: the wallpapers of one group, a page at a time. Tap one to use it. */
internal class WallpapersScreen(carContext: CarContext, private val group: String) : Screen(carContext) {
    private val items: List<WallpaperItem> = carContext.app.let { app ->
        val favorites = app.settings.read().favorites
        app.repository.items.value.filter { it.available && if (group == FAVORITES) it.entry.id in favorites else it.entry.category == group }
    }
    private val perPage = carContext.gridLimit().coerceAtLeast(1)
    private val pages = ((items.size + perPage - 1) / perPage).coerceIn(1, MAX_PAGES)
    private var page = 0
    private val icons = HashMap<String, CarIcon>()
    private var loadedPage = -1

    private fun pageItems() = items.drop(page * perPage).take(perPage)

    private fun load() {
        val wanted = page
        lifecycleScope.launch {
            for (item in pageItems()) {
                if (item.entry.id !in icons) carContext.app.repository.loadThumbnail(item.entry)?.let { icons[item.entry.id] = it.carIcon() }
            }
            loadedPage = wanted
            invalidate()
        }
    }

    init { load() }

    override fun onGetTemplate(): Template {
        val title = if (pages > 1) "$group · ${page + 1} of $pages" else group
        val builder = GridTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK)
        if (loadedPage != page) return builder.setLoading(true).build()
        val current = carContext.app.settings.read().homeId
        val fallback = CarIcon.Builder(IconCompat.createWithResource(carContext, R.drawable.ic_launcher_foreground)).build()
        val list = ItemList.Builder()
        for (item in pageItems()) {
            list.addItem(
                GridItem.Builder()
                    .setTitle(item.entry.name)
                    .setText(if (item.entry.id == current) "In use" else item.entry.category)
                    .setImage(icons[item.entry.id] ?: fallback, GridItem.IMAGE_TYPE_LARGE)
                    .setOnClickListener {
                        carContext.use(item)
                        invalidate() // moves the "In use" label
                    }
                    .build(),
            )
        }
        builder.setSingleList(list.build())
        if (pages > 1) {
            builder.setActionStrip(
                ActionStrip.Builder().addAction(
                    Action.Builder().setTitle(if (page + 1 < pages) "More" else "First page").setOnClickListener {
                        page = (page + 1) % pages
                        load()
                        invalidate()
                    }.build(),
                ).build(),
            )
        }
        return builder.build()
    }
}
