package io.github.novanity99.wallpaperselector.car

import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.testing.ScreenController
import androidx.car.app.testing.TestCarContext
import androidx.test.core.app.ApplicationProvider
import io.github.novanity99.wallpaperselector.App
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import android.os.Looper

/** Drives the Android Auto screens with the Car App Library's test host. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = App::class)
class CarScreensTest {
    private val app: App = ApplicationProvider.getApplicationContext()
    private val carContext = TestCarContext.createCarContext(app)

    /** Waits for the thumbnails (loaded off the main thread) and returns the finished grid. */
    private fun grid(get: () -> GridTemplate): GridTemplate {
        repeat(200) {
            shadowOf(Looper.getMainLooper()).idle()
            val t = get()
            if (!t.isLoading) return t
            Thread.sleep(25)
        }
        throw AssertionError("The screen stayed in its loading state")
    }

    private fun items(t: GridTemplate) = t.singleList!!.items.map { it as GridItem }

    @Test
    fun groupsScreenListsFavouritesAndCategories() {
        val screen = GroupsScreen(carContext)
        ScreenController(screen).moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        val titles = items(grid { screen.onGetTemplate() as GridTemplate }).map { it.title!!.toString() }
        assertEquals(listOf(FAVORITES, "Abstract", "Space", "Nature", "Neon/Cyber", "Minimal"), titles.take(6))
    }

    @Test
    fun tappingAWallpaperSelectsItAndPagesWork() {
        val screen = WallpapersScreen(carContext, "Space")
        ScreenController(screen).moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        var t = grid { screen.onGetTemplate() as GridTemplate }
        val first = items(t)
        assertTrue(first.isNotEmpty())
        assertTrue(t.title!!.toString().startsWith("Space"))

        val pick = first.last()
        pick.onClickDelegate!!.sendClick(object : androidx.car.app.OnDoneCallback {})
        shadowOf(Looper.getMainLooper()).idle()
        val chosen = app.settings.read().homeId
        assertEquals(pick.title!!.toString(), app.repository.items.value.first { it.entry.id == chosen }.entry.name)
        assertEquals(chosen, app.settings.read().lockId)

        // More than one page of Space wallpapers: the action strip turns the page.
        val strip = t.actionStrip
        assertFalse("expected a More button", strip == null)
        strip!!.actions.first().onClickDelegate!!.sendClick(object : androidx.car.app.OnDoneCallback {})
        t = grid { screen.onGetTemplate() as GridTemplate }
        assertNotEquals(first.map { it.title.toString() }, items(t).map { it.title.toString() })
    }

    @Test
    fun emptyFavouritesStillBuildAValidScreen() {
        val screen = WallpapersScreen(carContext, FAVORITES)
        ScreenController(screen).moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        // An empty list is not allowed in a grid, so the screen must cope without throwing.
        grid { screen.onGetTemplate() as GridTemplate }
    }
}
