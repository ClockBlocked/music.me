# MyBeats — Source Organization

This branch is based directly on `refactor/home-method-modules` (PR #4),
**not** on PR #5, because PR #5 used a different organization strategy.

## Reference

The uploaded `global.js` is used as an **organizational reference only**:
clear ownership, nested, purpose-specific objects, comments that describe
responsibilities, and readable method names. Its playback implementation,
paths, markup, and state model are **not** copied into MyBeats.

## What actually changed

Instead of just creating aliases that point to the original methods,
the original implementation of each safely selected method now lives in
an appropriately named **class-field object**:

```js
class Example {
  controls = {
    play: () => {
      // The ORIGINAL method implementation lives here.
    },
    pause: () => {
      // Its existing logic lives here, too.
    }
  };

  events = {
    bindControls: () => {
      // Original event handling goes here.
    }
  };

  // Old consumers continue to work without a simultaneous mass migration:
  play(...args) { return this.controls.play(...args); }
  pause(...args) { return this.controls.pause(...args); }
  bindControls(...args) { return this.events.bindControls(...args); }
}
```

Existing URLs, HTML templates, CSS selectors, public class names and
script-loading structure are intentionally retained.

### Source files with substantive method grouping

- `player.js`: AudioEngine, MediaSessionManager, PlayerManager
- `builder.js`: UIManager, Search, ContentEvents, OfflineCache, ContextMenu
- `navigator.js`: AppNavigator
- `shell.js`: AppShell
- `interactions.js`: PopupsManager, FavoritesPlaylistsManager, HeartButtonManager, HeartStore
- `core.js`: ColorExtractor, PersistenceManager
- `downloads.js`: ID3v2Writer, YouTubeService, VideoController
- `runtime.js`: FavoritesController, QueueController, PlaylistController, Runtime
- `navigator/routes/library/default.js`: Library
- `navigator/routes/artist.js`: Artists
- `navigator/routes/favorites/browse.js`: Favorites
- `navigator/routes/playlists/browse.js`: Playlists
- `navigator/routes/playlists/create.js`: CreatePlaylist
- `navigator/routes/playlists/edit.js`: EditPlaylist
- `navigator/routes/error.js`: Error404

`navigator/routes/home.js` and the accompanying
`navigator/routes/home/*.js` already separate Home implementations by
responsibility; they retain that module structure.

### Deliberately not rewritten

- `jQuery.js`, `library.json`, `library.js` — explicitly excluded.
- `boot.js` — startup ordering and initialization are tightly coupled.
- Remaining static-only utilities in `core.js` — changing public static
  APIs requires separate dependency analysis.
- Popup subclasses in `interactions.js` — inheritance and `super` calls
  merit separate, browser-tested changes.
- `layouts.js` — retained as a legacy rollback/reference file while the
  split route implementations are validated.
- The `DownloadManager` object in `downloads.js` — already follows a
  grouped object pattern, and no replacement is necessary.

## Compatibility and lifecycle

Class field groups are created **per instance**. Existing flat methods
delegate to grouped implementations to avoid breaking route handlers,
inline event attributes, player controls, media session callbacks, and
other consumers. The player remains persistent when pages change.

**The grouping itself is not a lazy-import mechanism.** The lazy route
loader from PR #4 remains responsible for loading route files on demand.
Do not add individual route script tags.

Event listeners, timers and observers are deliberately not destroyed merely
because a method moved to a new group. Cleanup belongs in explicit route
lifecycle logic and must not stop or reconstruct the global audio player.

## Validation and limitations

- All edited JavaScript files were syntax checked.
- Original method bodies were compared against the parent branch after
  normalizing indentation; none of the checked bodies were missing.
- These checks do **not** establish browser, lifecycle, audio or pixel-perfect
  visual equivalence. Template literal indentation can change during
  reformatting, even when markup content is otherwise retained.
- This PR should stay a draft until interactive regression testing confirms
  playback persistence, navigation, album/artist pages, search, favorites,
  playlist creation/editing and mobile layout.

## Recommended review sequence

1. Merge/test PR #4 before this stacked PR.
2. Review changed classes one at a time.
3. Run navigation and playback regression tests on a preview deployment.
4. Retarget this PR to `primary` after PR #4 is merged.
5. Only then consider removing compatibility methods, and only after
   searching every caller.
