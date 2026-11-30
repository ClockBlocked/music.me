// ////////////////////////////////////////////////////////////////////////
// Page Rendering
// ////////////////////////////////////////////////////////////////////////
class UIManager {
  constructor(state, audioPlayer, favorites) {
    this.state = state;
    this.audioPlayer = audioPlayer;
    this.favorites = favorites;

    this.isTransitioning = false;
    this.isBreadcrumbHidden = false;

    this.state.favoritesTab = "songs";
    this.state.selectedPlaylistName = null;
    this.state.isCreatingPlaylist = false;

    this.skipProgress = false;
    this.fragmentLoadDelay = 1500;
    this.popoverDelay = 400;

    this.favTabLoading = false;
    this.artistTabLoading = false;

    this.navigator = new AppNavigator(this);

    this.player = new PlayerManager(this);
    this.search = new Search(this);
    this.contentEvents = new ContentEvents(this);
    // Page instances are constructed only on first navigation to each route.
    this.homePage = null;
    this.libraryPage = null;
    this.favoritesPage = null;
    this.playlistsPage = null;
    this.editPlaylistPage = null;
    this.createPlaylistPage = null;
    this.artistPage = null;
    this.errorPage = null;
    this._pageLoads = new Map();

    this.init();

    window.NProgress?.configure({
      showSpinner: true,
      speed: 300,
      trickleSpeed: 600,
    });
  }
















  toggleTheme() { Prefs.applyTheme(Prefs.nextToggle()); }


  openSearch()  { this.search.openSearch(); }
  closeSearch() { this.search.closeSearch(); }
  showArtistPopover(artistId, event) { this.contentEvents.showArtistPopover(artistId, event); }
  closePlayerDrawer() { this.player.closeDrawer(); }
  openPlayerDrawer()  { this.player.openDrawer(); }
  updateMiniPlayer()  { this.player.renderMiniPlayer(); }
  updateProgressOnly() { this.player.updateProgressOnly(); }







  // NAVIGATION — operations grouped by responsibility.
  navigation = {
    // ensurePage — original method implementation.
    ensurePage: async (page) => {
      const mapping = {
        home: "homePage",
        library: "libraryPage",
        favorites: "favoritesPage",
        playlists: "playlistsPage",
        editPlaylist: "editPlaylistPage",
        createPlaylist: "createPlaylistPage",
        artist: "artistPage",
        "404": "errorPage",
      };
      const key = Object.hasOwn(mapping, page) ? page : "404";
      const property = mapping[key];
      if (this[property]) return this[property];
      if (!this._pageLoads.has(key)) {
        const loading = window.RouteLoader.load(key)
          .then((Page) => {
            if (!this[property]) this[property] = new Page(this);
            return this[property];
          })
          .catch((err) => {
            this._pageLoads.delete(key);
            throw err;
          });
        this._pageLoads.set(key, loading);
      }
      return this._pageLoads.get(key);
    },

    // navigate — original method implementation.
    navigate: (page, artistId = null, albumId = null) => {
      if (!this.skipProgress && window.NProgress) NProgress.start();
      this.skipProgress = false;
      return this.navigator.go(page, { artistId, albumId });
    },

    // editPlaylist — original method implementation.
    editPlaylist: (playlistId) => {
      const playlist = this.state.playlists.find((p) => String(p.id) === String(playlistId));
      this.state.editingPlaylistId = playlistId;
      this.state.selectedPlaylistName = playlist?.name || null;
      return this.navigator.goEditPlaylist(playlistId);
    },

    // createPlaylist — original method implementation.
    createPlaylist: async () => {
      const page = await this.ensurePage("createPlaylist");
      page.reset();
      this.state.selectedPlaylistName = null;
      return this.navigator.goCreatePlaylist?.() ?? this.navigator.go("createPlaylist");
    },
  };

  // EVENTS — operations grouped by responsibility.
  events = {
    // handlePopState — original method implementation.
    handlePopState: () => {
      this.navigator.onPopState();
    },
  };

  // VIEWS — operations grouped by responsibility.
  views = {
    // render — original method implementation.
    render: () => {
      this.main = document.getElementById("main-content");
      this.scrollToTop();

      if (this.isTransitioning) {
        if (this.transitionStart && Date.now() - this.transitionStart > 2000) {
          console.warn("[UIManager] Transition timeout — forcing reset");
          this.isTransitioning = false;
        } else {
          return;
        }
      }

      this.isTransitioning = true;
      this.transitionStart = Date.now();

      window.dispatchEvent(
        new CustomEvent("mybeats:page-change", {
          detail: { page: this.state.currentPage },
        })
      );

      this.routes();
      this.player.renderMiniPlayer();
    },

    // routes — original method implementation.
    routes: () => {
      const pageMap = {
        home: () => this.homePage.render(),
        library: () => this.libraryPage.render(),
        favorites: () => this.favoritesPage.render(),
        playlists: () => this.playlistsPage.render(),
        editPlaylist: () => this.editPlaylistPage.render(),
        createPlaylist: () => this.createPlaylistPage.render(),
        artist: () => this.artistPage.render(),
        404: () => this.errorPage.render(),
      };

      const main = this.main;
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const OUT_MS = reduceMotion ? 0 : 190;

      main.classList.remove("page-enter", "page-enter-active");
      main.classList.add("page-leave");

      setTimeout(() => {
        try {
          main.innerHTML =
            (pageMap[this.state.currentPage] ?? (() => "<div>Not found</div>"))();

          main.classList.remove("page-leave");
          main.classList.add("page-enter");

          requestAnimationFrame(() => {
            requestAnimationFrame(() => main.classList.add("page-enter-active"));
          });

          setTimeout(() => {
            main.classList.remove("page-enter", "page-enter-active");
            this.isTransitioning = false;
          }, reduceMotion ? 0 : 520);

          this.contentEvents.attachContentEvents();
          Spinner.pruneDetached();
          if (window.NProgress && NProgress.status !== null) NProgress.done();
          this.autoPlayDeepLink();
        } catch (err) {
          console.error("[UIManager] Page render error:", err);
          main.classList.remove("page-leave", "page-enter", "page-enter-active");
          this.isTransitioning = false;
          if (window.NProgress && NProgress.status !== null) NProgress.done();
        }
      }, OUT_MS);
    },

    // scrollSection — original method implementation.
    scrollSection: (title, cards) => {
      return `<section data-area="scroll" class="section container"><h2 class="section-header">${title}</h2><div class="scroll-row">${cards.join("")}</div></section>`;
    },

    // albumCard — original method implementation.
    albumCard: (artistId, artistName, albumId, albumName, coverUrl, index = 0) => {
      const album = this.state.getAlbumById(albumId);
      const isFav = albumId && this.favorites.isAlbum(albumId);
      const songCount = (album?.songs && album.songs.length) || album?.songCount || 0;

      return `
  <div class="card animate-fadeInUp" style="--d: ${index * 50}ms" data-artist-id="${artistId}" data-album-id="${albumId}">
    <div class="imgBx"><img src="${coverUrl}" alt="${Utils.esc(albumName)}" loading="lazy"></div>
    <div class="content">
      <div class="contentBx"><h3>${albumName}<br><span>${artistName} • ${songCount} song${songCount === 1 ? "" : "s"}</span></h3></div>
      <ul class="sci">
        <li style="--i:1"><a href="#" data-hover-action="play-album" data-artist-id="${artistId}" data-album-id="${albumId}" title="Play"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path opacity=".4" fill="currentColor" d="M48 256a208 208 0 1 0 416 0 208 208 0 1 0 -416 0zm128-88c0-8.7 4.7-16.7 12.3-20.9s16.8-4.1 24.3 .5l144 88c7.1 4.4 11.5 12.1 11.5 20.5s-4.4 16.1-11.5 20.5l-144 88c-7.4 4.5-16.7 4.7-24.3 .5S176 352.7 176 344l0-176z"/><path fill="currentColor" d="M256 48a208 208 0 1 1 0 416 208 208 0 1 1 0-416zm0 464a256 256 0 1 0 0-512 256 256 0 1 0 0 512zM212.5 147.5c-7.4-4.5-16.7-4.7-24.3-.5S176 159.3 176 168l0 176c0 8.7 4.7 16.7 12.3 20.9s16.8 4.1 24.3-.5l144-88c7.1-4.4 11.5-12.1 11.5-20.5s-4.4-16.1-11.5-20.5l-144-88zM298 256l-74 45.2 0-90.4 74 45.2z"/></svg></a></li>
        <li style="--i:2"><a href="#" data-hover-action="shuffle-album" data-artist-id="${artistId}" data-album-id="${albumId}" title="Shuffle"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="currentColor" d="M425 31l80 80c9.4 9.4 9.4 24.6 0 33.9l-80 80c-9.4 9.4-24.6 9.4-33.9 0s-9.4-24.6 0-33.9l39-39-74.1 0c-15.1 0-29.3 7.1-38.4 19.2l-33.6 44.8-30-40 25.2-33.6C297.3 118.2 325.8 104 356 104l74.1 0-39-39c-9.4-9.4-9.4-24.6 0-33.9s24.6-9.4 33.9 0zM194 336l-25.2 33.6C150.7 393.8 122.2 408 92 408l-68 0c-13.3 0-24-10.7-24-24s10.7-24 24-24l68 0c15.1 0 29.3-7.1 38.4-19.2L164 296 194 336zm197-49c9.4-9.4 24.6-9.4 33.9 0l80 80c9.4 9.4 9.4 24.6 0 33.9l-80 80c-9.4 9.4-24.6 9.4-33.9 0s-9.4-24.6 0-33.9l39-39-74.1 0c-30.2 0-58.7-14.2-76.8-38.4L130.4 171.2C121.3 159.1 107.1 152 92 152l-68 0c-13.3 0-24-10.7-24-24s10.7-24 24-24l68 0c30.2 0 58.7 14.2 76.8 38.4L317.6 340.8c9.1 12.1 23.3 19.2 38.4 19.2l74.1 0-39-39c-9.4-9.4-9.4-24.6 0-33.9z"/></svg></a></li>
        <li style="--i:3"><a href="#" class="${isFav ? "favorited" : ""}" data-hover-action="favorite-album" data-album-id="${albumId}" title="Favorite"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path opacity=".4" fill="currentColor" d="M48 256a208 208 0 1 0 416 0 208 208 0 1 0 -416 0zm96-21.3c0-32.4 26.3-58.7 58.7-58.7 18.5 0 35.9 8.7 46.9 23.5l6.4 8.5 6.4-8.5c11.1-14.8 28.5-23.5 46.9-23.5 32.4 0 58.7 26.3 58.7 58.7l0 5.3c0 49.1-65.8 98.1-96.5 118.3-9.5 6.2-21.5 6.2-30.9 0-30.7-20.2-96.5-69.3-96.5-118.3l0-5.3z"/><path fill="currentColor" d="M256 48a208 208 0 1 1 0 416 208 208 0 1 1 0-416zm0 464a256 256 0 1 0 0-512 256 256 0 1 0 0 512zm-6.4-312.5c-11.1-14.8-28.5-23.5-46.9-23.5-32.4 0-58.7 26.3-58.7 58.7l0 5.3c0 49.1 65.8 98.1 96.5 118.3 9.5 6.2 21.5 6.2 30.9 0 30.7-20.2 96.5-69.3 96.5-118.3l0-5.3c0-32.4-26.3-58.7-58.7-58.7-18.5 0-35.9 8.7-46.9 23.5l-6.4 8.5-6.4-8.5z"/></svg></a></li>
        <li style="--i:4"><a href="#" data-hover-action="album-playlist" data-artist-id="${artistId}" data-album-id="${albumId}" title="Add to playlist"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 576 512"><path opacity=".4" fill="currentColor" d="M64 240l261.8 0c-14.7 9.8-28 21.5-39.4 34.9-9.7-1.9-19.9-2.9-30.4-2.9-63.1 0-114.3 35.8-114.3 80 0 41 44.1 74.8 100.8 79.5 1.8 11.2 4.7 22.1 8.4 32.5L96 464 64 240z"/><path fill="currentColor" d="M152 0c-13.3 0-24 10.7-24 24s10.7 24 24 24l208 0c13.3 0 24-10.7 24-24S373.3 0 360 0L152 0zM104 96c-13.3 0-24 10.7-24 24s10.7 24 24 24l304 0c13.3 0 24-10.7 24-24s-10.7-24-24-24L104 96zM484.3 208.6C475.1 198 461.9 192 448 192L64 192c-13.9 0-27.1 6-36.3 16.6S14.5 233 16.5 246.8l32 224C51.9 494.4 72.1 512 96 512l180 0c-10.5-14.6-19-30.7-25.1-48L96 464 64 240 325.8 240c30.4-20.2 66.9-32 106.2-32 20.3 0 39.8 3.1 58.1 8.9-1.6-3-3.6-5.8-5.8-8.4zM256 272c-63.1 0-114.3 35.8-114.3 80 0 41 44.1 74.8 100.8 79.5-1.7-10.2-2.6-20.7-2.6-31.5 0-9.5 .7-18.8 2-27.8-10.7-3.6-18-11.3-18-20.2 0-11.7 12.9-21.4 29.3-22.3 7.9-20.2 19.2-38.7 33.1-54.8-9.7-1.9-19.9-2.9-30.4-2.9zM432 544a144 144 0 1 0 0-288 144 144 0 1 0 0 288zm16-208l0 48 48 0c8.8 0 16 7.2 16 16s-7.2 16-16 16l-48 0 0 48c0 8.8-7.2 16-16 16s-16-7.2-16-16l0-48-48 0c-8.8 0-16-7.2-16-16s7.2-16 16-16l48 0 0-48c0-8.8 7.2-16 16-16s16 7.2 16 16l48 0 0-48c0-8.8 7.2-16 16-16s16 7.2 16 16z"/></svg></a></li>
      </ul>
    </div>
  </div>
      `;
    },

    // artistCard — original method implementation.
    artistCard: (artist, index = 0) => {
      const isFav = this.favorites.isArtist(artist.id);
      const albumCount = (artist.albums && artist.albums.length) || artist.albumCount || 0;
      const imageUrl = artist.imageUrl || window.MusicStore?.portraitUrl(artist.portrait) || "";

      return `
  <div class="card animate-fadeInUp" style="--d: ${index * 60}ms" data-artist-id="${artist.id}">
    <div class="imgBx"><img src="${imageUrl}" alt="${Utils.esc(artist.artist)}" loading="lazy"></div>
    <div class="content">
      <div class="contentBx"><h3>${artist.artist}<br><span>${artist.genre || "Artist"} • ${albumCount} album${albumCount === 1 ? "" : "s"}</span></h3></div>
      <ul class="sci">
        <li style="--i:1"><a href="#" data-hover-action="view-artist" data-artist-id="${artist.id}" title="View">${Icons.general.eye(16)}</a></li>
        <li style="--i:2"><a href="#" data-hover-action="play-artist" data-artist-id="${artist.id}" title="Play top">${Icons.player.play(16)}</a></li>
        <li style="--i:3"><a href="#" class="${isFav ? "favorited" : ""}" data-hover-action="favorite-artist" data-artist-id="${artist.id}" title="Favorite">${Icons.general.heart(16, isFav)}</a></li>
      </ul>
    </div>
  </div>
      `;
    },

    // recentCard — original method implementation.
    recentCard: (song, index = 0) => {
      return `
        <div data-card="album" class="card animate-fadeInUp" style="--w: 140px; --d: ${index * 50}ms">
          <div class="art-wrap" data-song-id="${song.id}" data-play-source="home">
            <img src="${song.coverUrl}" alt="${Utils.esc(song.title)}" loading="lazy">
            <div class="art-overlay"><span class="play-glyph">${Icons.player.play(16)}</span></div>
          </div>
          <div class="card-info"><p class="primary">${song.title}</p><p class="secondary">${song.artist}</p></div>
        </div>
      `;
    },

    // songRow — original method implementation.
    songRow: (song, index, showDuration = true) => {
      const artistId = song.artistId;
      const albumId = song.albumId;
      return `
        <div class="song-row animate-fadeInUp" style="--d: ${index * 25}ms">
          <button class="main" data-song-id="${song.id}">
            <img src="${song.coverUrl}" class="cover">
            <div class="info">
              <p class="title">${song.title}</p>
              <p class="sub">${this.artistNameTooltip(artistId)} • <span class="album-link" data-artist-id="${artistId}" data-album-id="${albumId}" onclick="event.stopPropagation(); window.uiManager.navigate('artist', '${artistId}', '${albumId}')">${song.album}</span></p>
            </div>
          </button>
          <button class="downloadBtn" data-action="download-song" data-song-id="${song.id}" data-song-title="${song.title}" data-song-thumbnail="${song.coverUrl}" title="Download">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          ${showDuration ? `<span class="time">${song.duration}</span>` : ""}
          <button class="heart ${this.favorites.isSong(song.id) ? "favorited" : ""}" data-fav-song="${song.id}">${this.likeStatus("song", this.favorites.isSong(song.id), false, null)}</button>
        </div>
      `;
    },

    // artistNameTooltip — original method implementation.
    artistNameTooltip: (artistId, displayText = null) => {
      const artist = this.state.getArtistById(artistId);
      if (!artist) return displayText || "Unknown";
      const name = artist.artist;
      const text = displayText || name;
      return `
      <div class="tooltip-wrapper" tabindex="0" role="button">
        <span class="text">${text}
          <span class="popup" role="tooltip" onclick="event.stopPropagation(); window.uiManager.navigate('artist', '${artistId}')">View Artist</span>
        </span>
      </div>
      `;
    },

    // showSettingsModal — original method implementation.
    showSettingsModal: () => {
      const popups = window.popups;
      if (!popups) return;

      const currentTheme = Prefs.theme();
      const darkThemes = Prefs.listThemes().filter((t) => t.dark);
      const lightThemes = Prefs.listThemes().filter((t) => !t.dark);

      const themeCard = ({ key, label, preview }) => `
        <button type="button" class="popups-theme-card ${key === currentTheme ? "active" : ""}"
                data-theme-option="${key}" role="radio" aria-checked="${key === currentTheme}" aria-label="${label} theme">
          <span class="popups-theme-preview" style="--preview-bg:${preview.bg};--preview-card:${preview.card};--preview-text:${preview.text};--preview-accent:${preview.accent};">
            <span class="popups-theme-preview-bar"></span>
            <span class="popups-theme-preview-body"><span class="popups-theme-preview-chip"></span><span class="popups-theme-preview-line"></span></span>
            <span class="popups-theme-check"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>
          </span>
          <span class="popups-theme-name">${label}</span>
        </button>
      `;

      const content = document.createElement("div");
      content.className = "popups-settings";
      content.innerHTML = `
        <section class="popups-settings-section">
          <p class="popups-settings-label">Color scheme — Dark</p>
          <div class="popups-theme-grid" role="radiogroup" aria-label="Dark color schemes">${darkThemes.map(themeCard).join("")}</div>
        </section>
        <section class="popups-settings-section">
          <p class="popups-settings-label">Color scheme — Light</p>
          <div class="popups-theme-grid" role="radiogroup" aria-label="Light color schemes">${lightThemes.map(themeCard).join("")}</div>
        </section>
        <section class="popups-settings-section">
          <p class="popups-settings-label">Playback</p>
          <label class="popups-toggle"><input type="checkbox" id="pref-fade" ${Prefs.get("fadeTransitions") ? "checked" : ""}><span>Fade transitions between tracks</span></label>
          <label class="popups-toggle"><input type="checkbox" id="pref-radio" ${Prefs.get("radioAutoplay") ? "checked" : ""}><span>Radio autoplay when queue ends</span></label>
        </section>
      `;

      popups.modal({
        title: "Settings", size: "md", content, closable: true, autoClose: false,
        onClose: () => {
          document.documentElement.classList.remove("modal-open");
          document.body.classList.remove("modal-open");
        },
      });

      document.documentElement.classList.add("modal-open");
      document.body.classList.add("modal-open");

      const setActiveCard = (activeEl) => {
        content.querySelectorAll(".popups-theme-card").forEach((el) => {
          const on = el === activeEl;
          el.classList.toggle("active", on);
          el.setAttribute("aria-checked", String(on));
        });
      };

      content.querySelectorAll(".popups-theme-card").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.themeOption;
          if (!next || !Prefs.isValidTheme(next)) return;
          Prefs.applyTheme(next);
          setActiveCard(btn);
          popups.toast({ message: `Theme: ${Prefs.THEMES[next].label}` });
        });
      });

      content.querySelector("#pref-fade")?.addEventListener("change", (e) => {
        Prefs.set("fadeTransitions", e.target.checked);
        popups.toast({ message: e.target.checked ? "Fade transitions on" : "Fade transitions off" });
      });

      content.querySelector("#pref-radio")?.addEventListener("change", (e) => {
        Prefs.set("radioAutoplay", e.target.checked);
        popups.toast({ message: e.target.checked ? "Radio autoplay on" : "Radio autoplay off" });
      });

      setTimeout(() => {
        content.querySelector(".popups-theme-card.active, .popups-theme-card, input, button")?.focus();
      }, 50);
    },

    // showShortcutsHelp — original method implementation.
    showShortcutsHelp: () => {
      const shortcuts = [
        ["Space", "Play / Pause"], ["←", "Previous track"], ["→", "Next track"],
        ["↑", "Volume up"], ["↓", "Volume down"], ["M", "Mute"],
        ["L", "Favorite current song"], ["S", "Shuffle"], ["R", "Cycle repeat mode"],
        ["Q", "Up Next queue"], ["Ctrl/⌘ + K", "Search"], ["?", "This help"], ["Esc", "Close dialogs"],
      ];
      this.state.modalOpen(`
        <div data-modal="shortcuts" class="shortcuts-help">
          <div class="head">
            <h2 class="title">Keyboard Shortcuts</h2>
            <button onclick="window.closeModal()" class="close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </div>
          <div data-list="shortcuts" class="grid">
            ${shortcuts.map(([key, description]) => `
              <div class="row"><span class="desc">${description}</span><kbd class="kbd">${key}</kbd></div>
            `).join("")}
          </div>
        </div>
      `);
    },
  };

  // SYNC — operations grouped by responsibility.
  sync = {
    // updateFullPlayer — original method implementation.
    updateFullPlayer: () => {
      const drawer = document.getElementById("full-player-drawer");
      if (drawer) this.player.softUpdateDrawer(drawer);
      else if (this.state.isDrawerOpen) this.player.renderFullPlayer();
    },

    // refreshArtistContent — original method implementation.
    refreshArtistContent: (artistId, albumId) => {
      return this.navigator.goArtist(artistId, albumId);
    },

    // refreshFavoritesContent — original method implementation.
    refreshFavoritesContent: (tab) => {
      if (this.favTabLoading) return;
      const favContainer = document.getElementById("favorites-content");
      if (!favContainer) return;

      this.favTabLoading = true;
      const spinner = new Spinner({ container: favContainer, delay: 120, minDuration: 300 });
      spinner.show();

      this.state.favoritesTab = tab;
      history.pushState(null, "", `/favorites/${tab}`);
      this.navigator.updateBreadcrumbs();

      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
      });

      setTimeout(async () => {
        favContainer.innerHTML = await this.favoritesPage.tabContent(tab);
        this.contentEvents.attachContentEvents();
        spinner.hide();
        setTimeout(() => spinner.remove(), 400);
        this.favTabLoading = false;
      }, 200);
    },

    // toggleFavAndReRender — original method implementation.
    toggleFavAndReRender: async (songId) => {
      await window.heartManager?.toggle("song", songId);
    },
  };

  // UTILS — operations grouped by responsibility.
  utils = {
    // scrollToTop — original method implementation.
    scrollToTop: (duration = 500) => {
      const startY = window.scrollY;
      const startTime = performance.now();
      const ease = (t) => 1 - Math.pow(1 - t, 4);
      const step = (now) => {
        const progress = Math.min((now - startTime) / duration, 1);
        window.scrollTo(0, startY * (1 - ease(progress)));
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },

    // likeStatus — original method implementation.
    likeStatus: (type, isFavorite, isHovered, tempState) => {
      if (tempState === "error" || tempState === "exclamation") return `<i class="fa-solid fa-heart-circle-exclamation error-icon"></i>`;
      if (tempState === "check" || tempState === "confirm") return `<i class="fa-solid fa-heart-circle-check confirm-icon"></i>`;
      if (isFavorite) return isHovered ? `<i class="fa-solid fa-heart-circle-minus hover-liked-icon"></i>` : `<i class="fa-solid fa-heart liked-icon"></i>`;
      return isHovered ? `<i class="fa-solid fa-heart-circle-plus hover-not-liked-icon"></i>` : `<i class="fa-solid fa-heart not-liked-icon"></i>`;
    },
  };

  // PLAYBACK — operations grouped by responsibility.
  playback = {
    // autoPlayDeepLink — original method implementation.
    autoPlayDeepLink: async () => {
      const songId = this.state.pendingDeepLinkSong;
      if (!songId) return;
      this.state.pendingDeepLinkSong = null;

      const url = new URL(window.location.href);
      url.searchParams.delete("song");
      history.replaceState(null, "", url.pathname + (url.search ? url.search : "") + url.hash);

      if (this.state.currentPage !== "artist") return;

      let song = this.state.getSongById(songId);
      if (!song && this.state.artistId) {
        const albumId = this.state.selectedAlbumId;
        if (albumId) {
          await window.MusicStore.loadAlbum(this.state.artistId, albumId).catch(() => null);
        }
        song = this.state.getSongById(songId);
      }
      if (!song) return;

      const queue = await Utils.albumQueue(song.artistId, song.albumId);
      const startSong = queue.find((s) => Utils.id(s.id) === Utils.id(songId)) || song;
      this.audioPlayer.playSong(startSong, queue.length ? queue : null, true, "album");
    },
  };

  // LIFECYCLE — operations grouped by responsibility.
  lifecycle = {
    // init — original method implementation.
    init: () => {
      this.render = this.render.bind(this);
      this.navigate = this.navigate.bind(this);
      this.handlePopState = this.handlePopState.bind(this);

      AppListeners.bindAll(this);
      this.navigator.syncFromUrl();
      window.addEventListener("popstate", this.handlePopState);
    },
  };

  // Legacy APIs remain callable until existing consumers are migrated.
  async ensurePage(...args) {
    return this.navigation.ensurePage(...args);
  }
  navigate(...args) {
    return this.navigation.navigate(...args);
  }
  editPlaylist(...args) {
    return this.navigation.editPlaylist(...args);
  }
  async createPlaylist(...args) {
    return this.navigation.createPlaylist(...args);
  }
  handlePopState(...args) {
    return this.events.handlePopState(...args);
  }
  render(...args) {
    return this.views.render(...args);
  }
  routes(...args) {
    return this.views.routes(...args);
  }
  scrollSection(...args) {
    return this.views.scrollSection(...args);
  }
  albumCard(...args) {
    return this.views.albumCard(...args);
  }
  artistCard(...args) {
    return this.views.artistCard(...args);
  }
  recentCard(...args) {
    return this.views.recentCard(...args);
  }
  songRow(...args) {
    return this.views.songRow(...args);
  }
  artistNameTooltip(...args) {
    return this.views.artistNameTooltip(...args);
  }
  showSettingsModal(...args) {
    return this.views.showSettingsModal(...args);
  }
  showShortcutsHelp(...args) {
    return this.views.showShortcutsHelp(...args);
  }
  updateFullPlayer(...args) {
    return this.sync.updateFullPlayer(...args);
  }
  refreshArtistContent(...args) {
    return this.sync.refreshArtistContent(...args);
  }
  refreshFavoritesContent(...args) {
    return this.sync.refreshFavoritesContent(...args);
  }
  async toggleFavAndReRender(...args) {
    return this.sync.toggleFavAndReRender(...args);
  }
  scrollToTop(...args) {
    return this.utils.scrollToTop(...args);
  }
  likeStatus(...args) {
    return this.utils.likeStatus(...args);
  }
  async autoPlayDeepLink(...args) {
    return this.playback.autoPlayDeepLink(...args);
  }
  init(...args) {
    return this.lifecycle.init(...args);
  }
}

// ////////////////////////////////////////////////////////////////////////
// Event Listeners
// ////////////////////////////////////////////////////////////////////////
class AppListeners {
  static global(ui) {
    return [
      {
        el: document.getElementById("modal-overlay"),
        type: "click",
        handler: () => ui.state.modalClose(),
      },
      {
        el: document,
        type: "contextmenu",
        handler: (e) => {
          e.preventDefault();
          const target = e.target.closest(
            "[data-artist-id], [data-album-id], [data-song-id], [data-playlist-id]"
          );
          if (!target) return;
          const { artistId, albumId, songId, playlistId } = target.dataset;
          if (window.contextMenu?.show) {
            window.contextMenu.show(e.clientX, e.clientY, { artistId, albumId, songId, playlistId });
          }
        },
      },
      {
        el: window,
        type: "keydown",
        handler: (e) => {
          const tag = e.target.tagName;
          if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;

          if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            ui.showShortcutsHelp();
            return;
          }
          if (e.ctrlKey || e.metaKey || e.altKey) return;

          switch (e.code) {
            case "Space":      e.preventDefault(); ui.audioPlayer.togglePlay(); break;
            case "ArrowLeft":  e.preventDefault(); ui.audioPlayer.skipBack(); break;
            case "ArrowRight": e.preventDefault(); ui.audioPlayer.skipForward(); break;
            case "ArrowUp":    e.preventDefault(); ui.audioPlayer.setVolume(ui.state.volume + 0.05); break;
            case "ArrowDown":  e.preventDefault(); ui.audioPlayer.setVolume(ui.state.volume - 0.05); break;
            case "KeyM":       ui.audioPlayer.toggleMute(); break;
            case "KeyL":       if (ui.state.currentSong) ui.toggleFavAndReRender(ui.state.currentSong.id); break;
            case "KeyS":       ui.audioPlayer.toggleShuffle(); break;
            case "KeyR":       ui.audioPlayer.cycleRepeat(); break;
            case "KeyQ":
              if (!ui.state.isDrawerOpen) { ui.openPlayerDrawer(); ui.player.openQueue(); }
              else ui.player.toggleQueue();
              break;
            case "Escape":
              if (ui.state.isDrawerOpen) ui.closePlayerDrawer();
              if (document.querySelector(".modal.active")) ui.state.modalClose();
              break;
          }
        },
      },
    ];
  }

  static static(ui) {
    const navButtons = document.querySelectorAll("nav .link[data-nav]");
    return Array.from(navButtons).map((btn) => ({
      el: btn,
      type: "click",
      handler: () => ui.navigate(btn.dataset.nav),
    }));
  }

  static init(ui) {
    return [
      {
        el: window,
        type: "popstate",
        handler: () => ui.navigator.onPopState(),
      },
      {
        el: document.getElementById("breadcrumb-toggle"),
        type: "click",
        handler: () => ui.navigator.toggleBreadcrumb(),
      },
      {
        el: document.getElementById("open-search"),
        type: "click",
        handler: () => ui.openSearch(),
      },
      {
        el: document.getElementById("close-search"),
        type: "click",
        handler: () => ui.closeSearch(),
      },
      {
        el: document.getElementById("search-overlay"),
        type: "click",
        handler: () => ui.closeSearch(),
      },
      // Both navbars (desktop sidebar + mobile top bar) carry these buttons,
      // so bind every match rather than only the first one in the DOM.
      ...Array.from(document.querySelectorAll('[data-action="settings"]')).map((el) => ({
        el,
        type: "click",
        handler: () => ui.showSettingsModal(),
      })),
      ...Array.from(document.querySelectorAll('[data-dash="notifications"]')).map((el) => ({
        el,
        type: "click",
        handler: (e) => window.popups.showNotificationPanel(e.currentTarget),
      })),
      {
        setup: (bind) => {
          const input = document.getElementById("search-input");
          if (!input) return;
          let timer;
          const handler = (e) => {
            clearTimeout(timer);
            ui.state.searchQuery = e.target.value;
            timer = setTimeout(() => ui.search.updateDropdown(), 200);
          };
          input.addEventListener("input", handler);
          bind.push({ el: input, type: "input", handler });
        },
      },
      {
        setup: (bind) => {
          const handler = (e) => {
            if (e.key === "Escape" && ui.state.isSearchOpen) ui.closeSearch();
            if ((e.metaKey || e.ctrlKey) && e.key === "k") {
              e.preventDefault();
              ui.openSearch();
            }
          };
          document.addEventListener("keydown", handler);
          bind.push({ el: document, type: "keydown", handler });
        },
      },
      {
        immediate: () => { Prefs.applyTheme(Prefs.theme(), { persist: false }); },
      },
    ];
  }

  static add(ui) { return []; }
  static remove(ui) { return []; }

  static bindAll(ui) {
    const bindList = [];
    const attach = (arr) => {
      arr.forEach((item) => {
        if (item.setup) item.setup(bindList);
        else if (item.immediate) item.immediate();
        else if (item.el && item.type && item.handler) {
          item.el.addEventListener(item.type, item.handler);
          bindList.push(item);
        }
      });
    };
    attach(AppListeners.global(ui));
    attach(AppListeners.static(ui));
    attach(AppListeners.init(ui));
    attach(AppListeners.add(ui));
    return bindList;
  }
}

// ////////////////////////////////////////////////////////////////////////
// Binders
// ////////////////////////////////////////////////////////////////////////
class ContentEvents {
  constructor(ui) {
    this.ui = ui;
    this.popups = window.popups || new PopupsManager({ ui });
    this.popups.ui = ui;
  }

  esc(text = "") { return Utils.esc(text); }


  attachHeartEvents() { window.heartManager?.bindAll(document); }


  showArtistPopover(artistId, event) { return this.popups.showArtistPopover(artistId, event); }
  showSongMenu(songId, event) { return this.popups.showSongMenu(songId, event); }

  // EVENTS: cohesive behavior and related operations.
  events = {
    // setupHeartButton: original logic preserved.
    setupHeartButton: (btn, type, id) => {
      window.heartManager?.bindAll(btn?.parentElement || document);
    },

    // attachPlaylistEditorEvents: original logic preserved.
    attachPlaylistEditorEvents: (pageKey) => {
      const state = this.ui.state;
      const isCreate = pageKey === "createPlaylist";

      const playlist = isCreate
        ? state.draftPlaylist
        : state.playlists.find((p) => String(p.id) === String(state.editingPlaylistId));
      if (!playlist) return;

      const id = isCreate ? null : state.editingPlaylistId;
      const root = document.querySelector(
        `[data-page="${isCreate ? "create-playlist" : "edit-playlist"}"]`
      );
      if (!root) return;

      const commitField = (field, value) => {
        if (isCreate) {
          playlist[field] = value;
          return;
        }
        if (field === "name") window.favoritesPlaylists.renamePlaylist(id, value);
        else if (field === "description") window.favoritesPlaylists.updateDesc(id, value);
        else playlist[field] = value;
      };

      const commitTags = (tags) => {
        if (isCreate) { playlist.tags = tags; return; }
        window.favoritesPlaylists.updateTags(id, tags);
      };

      const commitOrder = (songs) => {
        if (isCreate) { playlist.songs = songs; this.ui.render(); return; }
        window.favoritesPlaylists.reorderSongs(id, songs);
        this.ui.render();
      };

      const removeAt = (index) => {
        const songId = playlist.songs[index];
        const song = state.getSongById(songId);
        if (isCreate) {
          const next = [...playlist.songs];
          next.splice(index, 1);
          playlist.songs = next;
          this.ui.render();
          return;
        }
        if (song) {
          window.favoritesPlaylists.removeSongFromPlaylist(id, songId);
        } else {
          const next = [...playlist.songs];
          next.splice(index, 1);
          window.favoritesPlaylists.reorderSongs(id, next);
          this.ui.render();
        }
      };

      const nameInput = root.querySelector("#edit-pl-name, #create-pl-name");
      const descInput = root.querySelector("#edit-pl-desc, #create-pl-desc");
      const tagWrap   = root.querySelector("#edit-pl-tags, #create-pl-tags");
      const list      = root.querySelector("#edit-playlist-songs, #create-playlist-songs");

      if (nameInput) {
        nameInput.addEventListener("input", () => {
          playlist.name = nameInput.value;
          if (isCreate) {
            const doneBtn = root.querySelector(".edit-playlist-done");
            if (doneBtn) doneBtn.disabled = !nameInput.value.trim();
          }
        });
        nameInput.addEventListener("change", () => commitField("name", nameInput.value));
      }

      if (descInput) {
        descInput.addEventListener("input", () => { playlist.description = descInput.value; });
        descInput.addEventListener("change", () => commitField("description", descInput.value));
      }

      if (tagWrap) {
        const input = tagWrap.querySelector(".edit-playlist-tag-input");
        input?.addEventListener("keydown", (e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const raw = input.value.trim();
          if (!raw) return;
          const vals = raw.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
          const tags = [...(playlist.tags || [])];
          vals.forEach((value) => {
            if (!tags.includes(value) && tags.length < 8) tags.push(value);
          });
          input.value = "";
          commitTags(tags);
          this.ui.render();
        });
        tagWrap.addEventListener("click", (e) => {
          const btn = e.target.closest(".edit-playlist-tag-remove");
          if (!btn) return;
          const tag = btn.dataset.tag;
          const tags = (playlist.tags || []).filter((t) => t !== tag);
          commitTags(tags);
          this.ui.render();
        });
      }

      root.querySelectorAll("[data-action]").forEach((btn) => {
        if (btn.dataset.action === "remove-song") return;

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const action = btn.dataset.action;

          switch (action) {
            case "back":
              state.draftPlaylist = null;
              this.ui.navigate("playlists");
              break;

            case "done":
              this.ui.navigate("playlists");
              break;

            case "create": {
              const draft = state.draftPlaylist;
              if (!draft || !draft.name.trim()) return;
              const newId = (crypto?.randomUUID?.() ?? `pl_${Date.now()}`);
              state.playlists.unshift({
                id: newId,
                name: draft.name.trim(),
                description: (draft.description || "").trim(),
                tags: [...(draft.tags || [])],
                songs: [...draft.songs],
                coverUrl: draft.coverUrl || null,
              });
              state.persist?.();
              state.draftPlaylist = null;
              state.selectedPlaylistName = null;
              state.showToast?.("Playlist created");
              this.ui.navigate("playlists");
              break;
            }

            case "delete-playlist":
              window.favoritesPlaylists._confirmDelete(id);
              break;

            case "shuffle-play": {
              const queue = isCreate
                ? (playlist.songs || []).map((sid) => state.getSongById(sid)).filter(Boolean)
                : state.buildPlaylistQueue(id);
              if (queue.length) {
                const shuffled = Utils.shuffle(queue);
                this.ui.audioPlayer.playSong(shuffled[0], shuffled, true, "playlist");
              }
              break;
            }

            case "add-songs":
              this.ui.navigate("library");
              break;

            case "change-cover":
              break;
          }
        });
      });

      if (list) {
        let dragIdx = null;
        list.querySelectorAll(".edit-playlist-song-row").forEach((row) => {
          row.addEventListener("dragstart", (e) => {
            dragIdx = parseInt(row.dataset.index, 10);
            row.classList.add("dragging");
            e.dataTransfer.effectAllowed = "move";
            try { e.dataTransfer.setData("text/plain", String(dragIdx)); } catch {}
          });
          row.addEventListener("dragend", () => {
            row.classList.remove("dragging");
            list.querySelectorAll(".edit-playlist-song-row")
                .forEach((r) => r.classList.remove("drop-target"));
            dragIdx = null;
          });
          row.addEventListener("dragover", (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            list.querySelectorAll(".edit-playlist-song-row")
                .forEach((r) => r.classList.remove("drop-target"));
            row.classList.add("drop-target");
          });
          row.addEventListener("drop", (e) => {
            e.preventDefault();
            const targetIdx = parseInt(row.dataset.index, 10);
            if (dragIdx === null || isNaN(targetIdx) || dragIdx === targetIdx) return;
            const newOrder = [...playlist.songs];
            const [moved] = newOrder.splice(dragIdx, 1);
            newOrder.splice(targetIdx, 0, moved);
            commitOrder(newOrder);
          });
        });

        list.addEventListener("click", (e) => {
          const btn = e.target.closest('[data-action="remove-song"]');
          if (!btn) return;
          e.stopPropagation();
          removeAt(parseInt(btn.dataset.index, 10));
        });
      }
    },

    // attachContentEvents: original logic preserved.
    attachContentEvents: () => {
      window.heartManager?.prune();
      window.heartManager?.bindAll(document);

      const mainContent = document.getElementById("main-content");
      if (mainContent && !mainContent.artistClicksBound) {
        mainContent.artistClicksBound = true;
        mainContent.addEventListener("click", (e) => {
          const el = e.target.closest("[data-artist-id]");
          if (!el) return;
          const artistId = el.dataset.artistId;
          const albumId = el.dataset.albumId || null;
          e.stopPropagation();
          this.ui.navigate("artist", artistId, albumId);
        });
        mainContent.addEventListener("dblclick", (e) => {
          const el = e.target.closest(".album-cover-wrap[data-artist-id][data-album-id]");
          if (!el) return;
          const { artistId, albumId } = el.dataset;
          if (!artistId || !albumId) return;
          Utils.albumQueue(artistId, albumId).then((queue) => {
            if (queue.length) this.ui.audioPlayer.playSong(queue[0], queue, true, "album");
          });
        });
      }

      document.querySelectorAll('[data-action="add-album-to-playlist"]').forEach((el) => {
        el.addEventListener("click", async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const album = this.ui.state.getAlbumById(el.dataset.albumId);
          if (album && album._discographyOnly) {
            await window.MusicStore.loadAlbum(album.artistId, album.id).catch(() => null);
          }
          const fresh = this.ui.state.getAlbumById(el.dataset.albumId);
          if (!fresh?.songs?.length) return;
          const firstSong = fresh.songs[0];
          window.favoritesPlaylists?.addToPlaylistModal?.(firstSong);
        });
      });

      document.querySelectorAll('[data-action="add-album-to-queue"]').forEach((el) => {
        el.addEventListener("click", async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const albumId = el.dataset.albumId;
          const stub = this.ui.state.getAlbumById(albumId);
          if (!stub) return;
          const album = await window.MusicStore.loadAlbum(stub.artistId, albumId).catch(() => null);
          if (!album?.songs?.length) return;
          const queue = await Utils.albumQueue(album.artistId, albumId);
          const currentQueue = this.ui.state.queue || [];
          this.ui.state.queue = [...currentQueue, ...queue];
          if (this.ui.state.currentSong) {
            this.ui.state.queueIndex = this.ui.state.queue.findIndex((s) => s.id == this.ui.state.currentSong.id);
          }
          this.ui.state.showToast(`Added ${queue.length} song${queue.length === 1 ? "" : "s"} to queue`);
        });
      });

      document.querySelectorAll("[data-song-id]").forEach((el) => {
        el.addEventListener("dblclick", async (e) => {
          if (e.target.closest(".downloadBtn")) return;
          const songId = el.dataset.songId;
          let song = this.ui.state.getSongById(songId);

          if (!song && el.dataset.context) {
            const ctx = JSON.parse(el.dataset.context);
            await window.MusicStore.loadAlbum(ctx.artistId, ctx.albumId).catch(() => null);
            song = this.ui.state.getSongById(songId);
          }
          if (!song) return;

          if (el.dataset.context) {
            const ctx = JSON.parse(el.dataset.context);
            const queue = await Utils.albumQueue(ctx.artistId, ctx.albumId);
            if (queue.length) {
              const start = queue.find((s) => IdUtils.norm(s.id) === IdUtils.norm(songId)) || queue[0];
              this.ui.audioPlayer.playSong(start, queue, true, "album");
              return;
            }
          }
          if (el.dataset.playlistId) {
            const queue = this.ui.state.buildPlaylistQueue(el.dataset.playlistId);
            if (queue.length) {
              const startSong = queue.find((s) => IdUtils.norm(s.id) === IdUtils.norm(songId)) || queue[0];
              this.ui.audioPlayer.playSong(startSong, queue, true, "playlist");
              return;
            }
          }
          this.ui.audioPlayer.playSong(song, null, true, el.dataset.playSource || null);
        });
      });

      document.querySelectorAll("[data-play-album]").forEach((el) => {
        el.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (e.detail > 1) return;
          const data = JSON.parse(el.dataset.playAlbum);
          const queue = await Utils.albumQueue(data.artistId, data.albumId);
          if (queue.length) this.ui.audioPlayer.playSong(queue[0], queue, true, "album");
        });
      });

      document.querySelectorAll("[data-playlist-play]").forEach((el) => {
        if (el._plPlayBound) return;
        el._plPlayBound = true;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const queue = this.ui.state.buildPlaylistQueue(el.dataset.playlistPlay);
          if (queue.length) {
            this.ui.audioPlayer.playSong(queue[0], queue, true, "playlist");
            this.ui.state.showToast("Playing playlist");
          } else {
            this.ui.state.showToast("Playlist is empty");
          }
        });
      });

      document.querySelectorAll("[data-playlist-view]").forEach((el) => {
        if (el._plViewBound) return;
        el._plViewBound = true;
        el.addEventListener("click", () => {
          const playlist = this.ui.state.playlists.find((p) => p.name === el.dataset.playlistView);
          if (!playlist) return;
          this.ui.navigator.goPlaylist(playlist.id);
        });
      });

      document.querySelectorAll("[data-playlist-shuffle]").forEach((el) => {
        if (el._plShuffleBound) return;
        el._plShuffleBound = true;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const queue = this.ui.state.buildPlaylistQueue(el.dataset.playlistShuffle);
          if (queue.length) {
            const shuffled = Utils.shuffle(queue);
            this.ui.audioPlayer.playSong(shuffled[0], shuffled, true, "playlist");
            this.ui.state.showToast("Shuffling playlist");
          } else {
            this.ui.state.showToast("Playlist is empty");
          }
        });
      });

      document.querySelectorAll("[data-more-song]").forEach((el) => {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          this.showSongMenu(el.dataset.moreSong, e);
        });
      });

      document.querySelectorAll(".add-to-playlist-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const song = this.ui.state.getSongById(btn.dataset.songId);
          if (song) this.ui.favorites.addToPlaylistModal(song);
        });
      });

      document.querySelectorAll(".artist-name-pill").forEach((el) => {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const artistId = el.dataset.artistId;
          if (artistId) this.showArtistPopover(artistId, e);
        });
      });

      document.querySelectorAll('[data-album-id][data-dynamic="true"]').forEach((el) => {
        el.addEventListener("click", () => {
          const artistId = IdUtils.norm(el.dataset.artistId);
          const albumId = IdUtils.norm(el.dataset.albumId);
          if (artistId && albumId) this.ui.navigate("artist", artistId, albumId);
        });
      });

      if (this.ui.state.currentPage === "playlists") {
        const createPlBtn = document.getElementById("create-playlist-btn");
        if (createPlBtn && !createPlBtn._hasListener) {
          createPlBtn._hasListener = true;
          createPlBtn.addEventListener("click", () => this.ui.createPlaylist());
        }

        document.querySelectorAll(".playlist-name-input, .playlist-description-input").forEach((el) => {
          el.addEventListener("input", (e) => {
            const playlist = this.ui.state.playlists.find((p) => p.id === e.target.dataset.playlistId);
            if (playlist) {
              playlist[e.target.dataset.field] = e.target.value;
              this.ui.state.persist();
            }
          });
        });

        document.querySelectorAll(".tag-input").forEach((input) => {
          input.addEventListener("keydown", (e) => {
            if (e.key !== "Enter" || !e.target.value.trim()) return;
            e.preventDefault();
            const playlist = this.ui.state.playlists.find((p) => p.id === e.target.dataset.playlistId);
            if (!playlist) return;
            const newTag = e.target.value.trim();
            if (!playlist.tags) playlist.tags = [];
            if (playlist.tags.includes(newTag)) return;
            playlist.tags.push(newTag);
            this.ui.state.persist();

            const chip = document.createElement("span");
            chip.className = "tag-chip animate-fadeIn";
            chip.style.background = "rgba(var(--bg-interactive))";
            const safeTag = newTag.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            chip.innerHTML = `${safeTag} <button class="remove-tag-btn" data-tag="${safeTag}">×</button>`;
            e.target.closest(".tags-container").insertBefore(chip, e.target);
            chip.querySelector(".remove-tag-btn").addEventListener("click", (ce) => {
              ce.stopPropagation();
              playlist.tags = playlist.tags.filter((t) => t !== ce.target.dataset.tag);
              this.ui.state.persist();
              chip.remove();
            });
            e.target.value = "";
          });
        });

        document.querySelectorAll(".remove-tag-btn").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const plId = e.target.closest(".tags-container").dataset.playlistId;
            const playlist = this.ui.state.playlists.find((p) => p.id === plId);
            if (playlist?.tags) {
              playlist.tags = playlist.tags.filter((t) => t !== e.target.dataset.tag);
              this.ui.state.persist();
              e.target.closest(".tag-chip").remove();
            }
          });
        });

        document.querySelectorAll(".remove-from-playlist-btn").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const playlist = this.ui.state.playlists.find((p) => p.id === btn.dataset.playlistId);
            if (playlist) {
              playlist.songs = playlist.songs.filter((sid) => String(sid) !== String(btn.dataset.songId));
              this.ui.state.persist();
              btn.closest(".song-row").remove();
            }
          });
        });

        document.querySelectorAll(".share-playlist-btn").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const playlist = this.ui.state.playlists.find((p) => p.id === btn.dataset.playlistId);
            if (!playlist) return;
            const shareText = `Playlist: ${playlist.name}\n${playlist.songs.length} songs\n${playlist.description || ""}`;
            if (navigator.share) navigator.share({ title: playlist.name, text: shareText });
            else navigator.clipboard?.writeText(shareText).then(() => this.ui.state.showToast("Playlist copied to clipboard"));
          });
        });
      }

      if (this.ui.state.currentPage === "editPlaylist") {
        this.attachPlaylistEditorEvents("editPlaylist");
      } else if (this.ui.state.currentPage === "createPlaylist") {
        this.attachPlaylistEditorEvents("createPlaylist");
      }

      document.querySelectorAll("[data-hover-action]").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          const action = btn.dataset.hoverAction;
          const { artistId, albumId, playlistId } = btn.dataset;
          const state = this.ui.state;

          switch (action) {
            case "play-album": {
              const queue = await Utils.albumQueue(artistId, albumId);
              if (queue.length) this.ui.audioPlayer.playSong(queue[0], queue, true, "album");
              break;
            }
            case "shuffle-album": {
              const queue = await Utils.albumQueue(artistId, albumId);
              if (queue.length) {
                const shuffled = Utils.shuffle(queue);
                this.ui.audioPlayer.playSong(shuffled[0], shuffled, true, "album");
              }
              break;
            }
            case "favorite-album": {
              await window.heartManager?.toggle("album", albumId);
              break;
            }
            case "album-playlist": {
              const stub = state.getAlbumById(albumId);
              if (!stub) break;
              const album = await window.MusicStore.loadAlbum(stub.artistId, albumId).catch(() => null);
              if (album?.songs?.length) window.favoritesPlaylists?.addToPlaylistModal?.(album.songs[0]);
              break;
            }
            case "view-artist": this.ui.navigate("artist", artistId); break;
            case "play-artist": {
              const artist = await window.MusicStore.loadArtist(artistId).catch(() => null);
              if (artist?.albums?.length) {
                const queue = await Utils.albumQueue(artistId, artist.albums[0].id);
                if (queue.length) this.ui.audioPlayer.playSong(queue[0], queue, true, "album");
              }
              break;
            }
            case "favorite-artist": {
              await window.heartManager?.toggle("artist", artistId);
              break;
            }
            case "play-playlist": {
              const queue = state.buildPlaylistQueue(playlistId);
              if (queue.length) this.ui.audioPlayer.playSong(queue[0], queue, true, "playlist");
              break;
            }
            case "shuffle-playlist": {
              const queue = state.buildPlaylistQueue(playlistId);
              if (queue.length) {
                const shuffled = Utils.shuffle(queue);
                this.ui.audioPlayer.playSong(shuffled[0], shuffled, true, "playlist");
              }
              break;
            }
            case "edit-playlist": this.ui.editPlaylist(playlistId); break;
            case "share-playlist": {
              const playlist = state.playlists.find((p) => String(p.id) === String(playlistId));
              if (!playlist) return;
              const shareText = `Playlist: ${playlist.name}\n${playlist.songs.length} songs\n${playlist.description || ""}`;
              if (navigator.share) navigator.share({ title: playlist.name, text: shareText });
              else if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(shareText).then(() => state.showToast("Playlist copied to clipboard"));
              }
              break;
            }
          }
        });
      });

      this.attachHeartEvents();

      document.querySelectorAll(".tab-btn").forEach((btn) => {
        if (btn._tabBound) return;
        btn._tabBound = true;
        btn.addEventListener("click", () => {
          this.ui.refreshFavoritesContent(btn.dataset.tab);
        });
      });

      window.saveToLibraryDrawer?.refreshSavedBadges?.();
      window.offlineCache?.badgeRows?.();
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  setupHeartButton(...args) {
    return this.events.setupHeartButton(...args);
  }
  attachPlaylistEditorEvents(...args) {
    return this.events.attachPlaylistEditorEvents(...args);
  }
  attachContentEvents(...args) {
    return this.events.attachContentEvents(...args);
  }
}

// ////////////////////////////////////////////////////////////////////////
// Service worker cache
// ////////////////////////////////////////////////////////////////////////
class OfflineCache {
  constructor(state) {
    this.state = state;
    this.cachedUrls = new Set();
    this.listening = false;
    this.init();
  }








  // CONTROLS: cohesive behavior and related operations.
  controls = {
    // init: original logic preserved.
    init: () => {
      if (!("serviceWorker" in navigator)) return;
      if (!this.listening) {
        this.listening = true;
        navigator.serviceWorker.addEventListener("message", (event) => {
          const data = event.data;
          if (!data || !data.type) return;
          if (data.type === "CACHE_STATUS_RESULT") {
            const urls = data.songs?.urls || [];
            this.cachedUrls = new Set(urls);
            this.badgeRows();
          }
          if (data.type === "SONG_CACHED" && data.url) {
            this.cachedUrls.add(data.url);
            this.badgeRows();
            this.state.showToast("Song available offline");
          }
        });
      }
      this.queryStatus();
      window.addEventListener("sw:controller-change", () => this.queryStatus());
      window.addEventListener("sw:ready", () => this.queryStatus());
    },

    // cacheSong: original logic preserved.
    cacheSong: (song) => {
      if (!song?.downloadPath) return;
      if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
        this.state.showToast("Offline caching unavailable");
        return;
      }
      if (this.isCached(song)) { this.state.showToast("Already available offline"); return; }
      navigator.serviceWorker.controller.postMessage({ type: "CACHE_SONG", url: this.normalizeUrl(song) });
      this.state.showToast("Caching song for offline…");
    },

    // removeSong: original logic preserved.
    removeSong: (song) => {
      if (!song?.downloadPath) return;
      const absolute = this.normalizeUrl(song);
      this.cachedUrls.delete(absolute);
      this.cachedUrls.delete(song.downloadPath);
      this.deleteFromCacheDb(absolute);
      this.deleteFromCacheDb(song.downloadPath);
      this.badgeRows();
      this.state.showToast("Offline copy removed");
    },

    // deleteFromCacheDb: original logic preserved.
    deleteFromCacheDb: (url) => {
      try {
        const request = indexedDB.open("mybeats-cache", 1);
        request.onsuccess = () => {
          try {
            const db = request.result;
            if (!db.objectStoreNames.contains("songs")) { db.close(); return; }
            const tx = db.transaction("songs", "readwrite");
            tx.objectStore("songs").delete(url);
            tx.oncomplete = () => db.close();
            tx.onerror = () => db.close();
          } catch (e) {}
        };
      } catch (e) {}
    },
  };

  // SYNC: cohesive behavior and related operations.
  sync = {
    // isCached: original logic preserved.
    isCached: (song) => {
      const absolute = this.normalizeUrl(song);
      return this.cachedUrls.has(absolute) || this.cachedUrls.has(song?.downloadPath);
    },

    // queryStatus: original logic preserved.
    queryStatus: () => {
      const send = () => {
        if (navigator.serviceWorker?.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "GET_CACHE_STATUS" });
        }
      };
      if (navigator.serviceWorker?.controller) send();
      else if (navigator.serviceWorker?.ready) navigator.serviceWorker.ready.then(send).catch(() => {});
    },
  };

  // VIEWS: cohesive behavior and related operations.
  views = {
    // badgeRows: original logic preserved.
    badgeRows: () => {
      document.querySelectorAll("[data-song-id]").forEach((row) => {
        const song = this.state.getSongById(row.dataset.songId);
        if (!song) return;
        const has = this.isCached(song);
        const existing = row.querySelector(".offline-badge");
        if (has && !existing) {
          const badge = document.createElement("span");
          badge.className = "offline-badge";
          badge.title = "Available offline";
          badge.innerHTML = Icons.general.checkBadge(12);
          const host = row.querySelector(".time") || row;
          host.appendChild(badge);
        } else if (!has && existing) {
          existing.remove();
        }
      });
    },
  };

  // UTILS: cohesive behavior and related operations.
  utils = {
    // normalizeUrl: original logic preserved.
    normalizeUrl: (song) => {
      if (!song?.downloadPath) return "";
      try { return new URL(song.downloadPath, window.location.origin).href; }
      catch (e) { return song.downloadPath; }
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  init(...args) {
    return this.controls.init(...args);
  }
  cacheSong(...args) {
    return this.controls.cacheSong(...args);
  }
  removeSong(...args) {
    return this.controls.removeSong(...args);
  }
  deleteFromCacheDb(...args) {
    return this.controls.deleteFromCacheDb(...args);
  }
  isCached(...args) {
    return this.sync.isCached(...args);
  }
  queryStatus(...args) {
    return this.sync.queryStatus(...args);
  }
  badgeRows(...args) {
    return this.views.badgeRows(...args);
  }
  normalizeUrl(...args) {
    return this.utils.normalizeUrl(...args);
  }
}

// ////////////////////////////////////////////////////////////////////////
// Top-bar search overlay + dropdown results
// ////////////////////////////////////////////////////////////////////////
class Search {
  constructor(ui) {
    this.ui = ui;
    this.activeIndex = -1;
    this.keyboardBound = false;
    this.lastQueue = null;
    this._allSongsPromise = null;
  }







  escapeText(text) { return Utils.esc(text == null ? "" : String(text)); }











  attachCategoryCollapse() {}
  attachSearchDropdownEvents() {}
  // CONTROLS: cohesive behavior and related operations.
  controls = {
    // openSearch: original logic preserved.
    openSearch: () => {
      this.ui.state.isSearchOpen = true;
      this.ui.state.searchQuery = "";
      document.querySelector(".breadcrumb-wrapper")?.classList.add("search-active");

      const searchBar = document.getElementById("search-bar");
      if (searchBar) {
        searchBar.classList.remove("hidden");
        searchBar.style.opacity = "0";
        requestAnimationFrame(() => { searchBar.style.opacity = "1"; });
        if (window.innerWidth > 768) setTimeout(() => document.getElementById("search-input")?.focus(), 150);
      }
      this.resetResults();
      this.bindKeyboard();
    },

    // closeSearch: original logic preserved.
    closeSearch: () => {
      this.ui.state.isSearchOpen = false;
      this.ui.state.searchQuery = "";
      document.querySelector(".breadcrumb-wrapper")?.classList.remove("search-active");
      const searchBar = document.getElementById("search-bar");
      if (searchBar) {
        searchBar.style.opacity = "0";
        setTimeout(() => {
          searchBar.classList.add("hidden");
          searchBar.style.opacity = "";
        }, 300);
      }
      const input = document.getElementById("search-input");
      if (input) input.value = "";
      this.resetResults();
    },

    // activateItem: original logic preserved.
    activateItem: async (el, forcePlay = false) => {
      if (!el) return;
      const d = el.dataset;
      const ui = this.ui;

      if (d.srSong) {
        const song = ui.state.getSongById(d.srSong);
        if (song) {
          ui.audioPlayer.playSong(song, this.lastQueue && this.lastQueue.length ? this.lastQueue : null, true, "search");
        }
        this.closeSearch();
        return;
      }
      if (d.srAlbum) {
        if (forcePlay) {
          const queue = await Utils.albumQueue(d.artistId, d.srAlbum);
          if (queue.length) ui.audioPlayer.playSong(queue[0], queue, true, "album");
        } else {
          ui.navigate("artist", d.artistId, d.srAlbum);
        }
        this.closeSearch();
        return;
      }
      if (d.srArtist) {
        if (forcePlay && ui.libraryPage?.playArtist) ui.libraryPage.playArtist(d.srArtist);
        else ui.navigate("artist", d.srArtist);
        this.closeSearch();
        return;
      }
      if (d.srPlaylist) {
        const playlist = (ui.state.playlists || []).find((p) => String(p.id) === String(d.srPlaylist));
        if (playlist) ui.navigator.goPlaylist(playlist.id);
        this.closeSearch();
      }
    },
  };

  // EVENTS: cohesive behavior and related operations.
  events = {
    // attachResultEvents: original logic preserved.
    attachResultEvents: (container) => {
      if (!container) return;
      if (!container.hasDelegatedResults) {
        container.hasDelegatedResults = true;
        container.addEventListener("click", (e) => {
          const more = e.target.closest("[data-more-song]");
          if (more) {
            e.stopPropagation();
            this.ui.contentEvents.showSongMenu(more.dataset.moreSong, e);
            return;
          }
          const play = e.target.closest("[data-sr-play]");
          if (play) { e.stopPropagation(); this.activateItem(play, true); return; }
          const item = e.target.closest("[data-sr-item]");
          if (item) {
            if (e.target.closest("[data-fav-song]")) return;
            this.activateItem(item, false);
          }
        });
      }
      container.querySelectorAll("[data-fav-song]").forEach((btn) =>
        this.ui.contentEvents.setupHeartButton(btn, "song", btn.dataset.favSong)
      );
    },

    // bindKeyboard: original logic preserved.
    bindKeyboard: () => {
      if (this.keyboardBound) return;
      const input = document.getElementById("search-input");
      if (!input) return;
      this.keyboardBound = true;

      input.addEventListener("keydown", (e) => {
        if (!this.ui.state.isSearchOpen) return;
        const items = [...document.querySelectorAll("#search-results-container [data-sr-item]")];
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!items.length) return;
          e.preventDefault();
          this.activeIndex = e.key === "ArrowDown"
            ? (this.activeIndex + 1) % items.length
            : (this.activeIndex - 1 + items.length) % items.length;
          items.forEach((el, i) => el.classList.toggle("sr-active", i === this.activeIndex));
          items[this.activeIndex].scrollIntoView?.({ block: "nearest" });
        } else if (e.key === "Enter") {
          if (!items.length) return;
          e.preventDefault();
          this.activateItem(items[this.activeIndex] || items[0], false);
        }
      });
    },
  };

  // VIEWS: cohesive behavior and related operations.
  views = {
    // renderHero: original logic preserved.
    renderHero: (top, query) => {
      const kindLabel = { song: "Song", artist: "Artist", album: "Album", playlist: "Playlist" };
      let art = "", title = "", sub = "", attrs = "", playBtn = "";

      if (top.kind === "song") {
        const s = top.ref;
        attrs = `data-sr-song="${this.escapeText(s.id)}"`;
        art = `<img src="${this.escapeText(s.coverUrl || "")}" alt="" loading="lazy">`;
        title = this.highlightText(s.title, query);
        sub = `${kindLabel.song} · ${this.highlightText(s.artist || "", query)}${s.album ? ` · ${this.highlightText(s.album, query)}` : ""}`;
        playBtn = `<button type="button" class="srHeroPlay" data-sr-play data-sr-song="${this.escapeText(s.id)}" aria-label="Play ${this.escapeText(s.title)}">${Icons.player.play(16)}</button>`;
      } else if (top.kind === "artist") {
        const a = top.ref;
        const albums = a.albums ? a.albums.length : 0;
        const songs = a.albums ? a.albums.reduce((n, alb) => n + (alb.songCount || 0), 0) : 0;
        attrs = `data-sr-artist="${this.escapeText(a.id)}"`;
        art = `<img src="${this.escapeText(a.imageUrl || "")}" alt="" loading="lazy">`;
        title = this.highlightText(a.artist, query);
        sub = `${kindLabel.artist}${a.genre ? ` · ${this.highlightText(a.genre, query)}` : ""} · ${albums} album${albums === 1 ? "" : "s"} · ${songs} song${songs === 1 ? "" : "s"}`;
        playBtn = `<button type="button" class="srHeroPlay" data-sr-play data-sr-artist="${this.escapeText(a.id)}" aria-label="Play ${this.escapeText(a.artist)}">${Icons.player.play(16)}</button>`;
      } else if (top.kind === "album") {
        const al = top.ref;
        attrs = `data-sr-album="${this.escapeText(al.albumId)}" data-artist-id="${this.escapeText(al.artistId)}"`;
        art = `<img src="${this.escapeText(al.coverUrl || "")}" alt="" loading="lazy">`;
        title = this.highlightText(al.albumName, query);
        sub = `${kindLabel.album}${al.year ? ` · ${this.escapeText(al.year)}` : ""} · ${this.highlightText(al.artistName, query)} · ${al.songCount} song${al.songCount === 1 ? "" : "s"}`;
        playBtn = `<button type="button" class="srHeroPlay" data-sr-play data-sr-album="${this.escapeText(al.albumId)}" data-artist-id="${this.escapeText(al.artistId)}" aria-label="Play ${this.escapeText(al.albumName)}">${Icons.player.play(16)}</button>`;
      } else {
        const p = top.ref;
        attrs = `data-sr-playlist="${this.escapeText(p.id)}"`;
        art = `<span class="srHeroArtFallback">${Icons.general.playlist(30)}</span>`;
        title = this.highlightText(p.name, query);
        sub = `${kindLabel.playlist} · ${p.songs.length} song${p.songs.length === 1 ? "" : "s"}`;
      }

      return `
        <div class="srHero" data-sr-item ${attrs} role="button" tabindex="-1">
          <span class="srHeroArt${top.kind === "artist" ? " round" : ""}">
            ${art}${playBtn}
          </span>
          <span class="srHeroBody">
            <span class="srHeroBadge">${Icons.general.sparkles(12)} Top result</span>
            <span class="srHeroTitle">${title}</span>
            <span class="srHeroSub">${sub}</span>
          </span>
        </div>
      `;
    },

    // songRow: original logic preserved.
    songRow: (song, index, query) => {
      const isFav = this.ui.favorites.isSong(song.id);
      return `
        <div class="srRow" data-sr-item data-sr-song="${this.escapeText(song.id)}" role="button" tabindex="-1" style="--sr-i:${index}">
          <span class="srRowNum">${index + 1}</span>
          <span class="srRowArt"><img src="${this.escapeText(song.coverUrl || "")}" alt="" loading="lazy"><span class="srRowPlay">${Icons.player.play(11)}</span></span>
          <span class="srRowText"><span class="srRowTitle">${this.highlightText(song.title, query)}</span><span class="srRowSub">${this.highlightText(song.artist || "", query)}${song.album ? ` · ${this.highlightText(song.album, query)}` : ""}</span></span>
          <button type="button" class="srIconBtn heart${isFav ? " favorited is-favorite" : ""}" data-fav-song="${this.escapeText(song.id)}" aria-label="Favorite ${this.escapeText(song.title)}">${this.ui.likeStatus("song", isFav, false, null)}</button>
          <button type="button" class="srIconBtn" data-more-song="${this.escapeText(song.id)}" aria-label="More options">${Icons.general.moreVert(15)}</button>
          <span class="srRowTime">${this.escapeText(song.duration || "")}</span>
        </div>
      `;
    },

    // albumCard: original logic preserved.
    albumCard: (album, index, query) => {
      return `
        <div class="srCard" data-sr-item data-sr-album="${this.escapeText(album.albumId)}" data-artist-id="${this.escapeText(album.artistId)}" role="button" tabindex="-1" style="--sr-i:${index}">
          <span class="srCardArt"><img src="${this.escapeText(album.coverUrl || "")}" alt="" loading="lazy"><button type="button" class="srCardPlay" data-sr-play data-sr-album="${this.escapeText(album.albumId)}" data-artist-id="${this.escapeText(album.artistId)}" aria-label="Play ${this.escapeText(album.albumName)}">${Icons.player.play(13)}</button></span>
          <span class="srCardTitle">${this.highlightText(album.albumName, query)}</span>
          <span class="srCardSub">${album.year ? `${this.escapeText(album.year)} · ` : ""}${this.highlightText(album.artistName, query)}</span>
        </div>
      `;
    },

    // artistCard: original logic preserved.
    artistCard: (artist, index, query) => {
      const albums = artist.albums ? artist.albums.length : 0;
      return `
        <div class="srCard srCardArtist" data-sr-item data-sr-artist="${this.escapeText(artist.id)}" role="button" tabindex="-1" style="--sr-i:${index}">
          <span class="srCardArt round"><img src="${this.escapeText(artist.imageUrl || "")}" alt="" loading="lazy"></span>
          <span class="srCardTitle">${this.highlightText(artist.artist, query)}</span>
          <span class="srCardSub">Artist · ${albums} album${albums === 1 ? "" : "s"}</span>
        </div>
      `;
    },

    // playlistRow: original logic preserved.
    playlistRow: (playlist, index, query) => {
      return `
        <div class="srRow" data-sr-item data-sr-playlist="${this.escapeText(playlist.id)}" role="button" tabindex="-1" style="--sr-i:${index}">
          <span class="srRowArt srRowArtPl">${Icons.general.playlist(20)}</span>
          <span class="srRowText"><span class="srRowTitle">${this.highlightText(playlist.name, query)}</span><span class="srRowSub">Playlist · ${playlist.songs.length} song${playlist.songs.length === 1 ? "" : "s"}</span></span>
          <span class="srRowGo">${Icons.general.arrowRight(15)}</span>
        </div>
      `;
    },

    // renderDropdown: original logic preserved.
    renderDropdown: () => {
      const query = (this.ui.state.searchQuery || "").trim();
      if (!query) return "";
      const { top, songs, artists, albums, playlists } = this.collectHits(query);
      this.lastQueue = songs.map((s) => s.ref);

      if (!top && !songs.length && !artists.length && !albums.length && !playlists.length) {
        return `
          <div class="srEmpty">
            <span class="srEmptyIcon">${Icons.general.search(26)}</span>
            <p class="srEmptyTitle">No results for &ldquo;${this.escapeText(query)}&rdquo;</p>
            <p class="srEmptySub">Check the spelling, or try a different song, artist, album or playlist.</p>
          </div>
        `;
      }

      const section = (label, inner) => `<section class="srSection"><h4 class="srLabel">${label}</h4>${inner}</section>`;

      let html = "";
      if (top) html += this.renderHero(top, query);
      if (songs.length) html += section("Songs", `<div class="srRows">${songs.map((h, i) => this.songRow(h.ref, i, query)).join("")}</div>`);
      if (albums.length) html += section("Albums", `<div class="srCards">${albums.map((h, i) => this.albumCard(h.ref, i, query)).join("")}</div>`);
      if (artists.length) html += section("Artists", `<div class="srCards">${artists.map((h, i) => this.artistCard(h.ref, i, query)).join("")}</div>`);
      if (playlists.length) html += section("Playlists", `<div class="srRows">${playlists.map((h, i) => this.playlistRow(h.ref, i, query)).join("")}</div>`);

      html += `
        <div class="srFoot">
          <span><kbd>&#8593;</kbd><kbd>&#8595;</kbd> navigate</span>
          <span><kbd>&#8629;</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      `;
      return html;
    },
  };

  // SYNC: cohesive behavior and related operations.
  sync = {
    // resetResults: original logic preserved.
    resetResults: () => {
      const el = document.getElementById("search-results-container");
      if (el) { el.className = "results hidden"; el.innerHTML = ""; }
      this.activeIndex = -1;
      this.lastQueue = null;
    },

    // updateDropdown: original logic preserved.
    updateDropdown: async () => {
      if (!this.ui.state.isSearchOpen) return;
      const query = (this.ui.state.searchQuery || "").trim();
      const el = this.getResultsEl();
      if (!el) return;
      if (!query) { this.resetResults(); return; }

      el.className = "srResults";
      el.innerHTML = `<div class="srEmpty"><span class="srEmptyIcon">${Icons.general.search(26)}</span><p class="srEmptyTitle">Searching…</p></div>`;

      if (!this._allSongsPromise) {
        this._allSongsPromise = window.MusicStore.loadAllSongs().catch(() => null);
      }
      await this._allSongsPromise;

      if (!this.ui.state.isSearchOpen) return;
      const currentQuery = (this.ui.state.searchQuery || "").trim();
      if (!currentQuery) { this.resetResults(); return; }

      el.innerHTML = this.renderDropdown();
      this.activeIndex = -1;
      this.attachResultEvents(el);
    },
  };

  // UTILS: cohesive behavior and related operations.
  utils = {
    // getResultsEl: original logic preserved.
    getResultsEl: () => {
      let el = document.getElementById("search-results-container");
      if (!el) {
        el = document.createElement("div");
        el.id = "search-results-container";
        const host = document.querySelector("#search-bar .panel") || document.getElementById("search-bar");
        host?.appendChild(el);
      }
      return el;
    },

    // collectHits: original logic preserved.
    collectHits: (query) => {
      const state = this.ui.state;
      const lower = query.toLowerCase();
      const score = (text) => {
        const t = (text || "").toLowerCase();
        if (!t || !lower) return 0;
        if (t === lower) return 3;
        if (t.startsWith(lower)) return 2;
        return t.includes(lower) ? 1 : 0;
      };

      const songs = Array.from(window.MusicStore.songCache.values());
      const songHits = songs
        .map((song) => ({ kind: "song", ref: song, sc: Math.max(score(song.title), score(song.artist) * 0.65, score(song.album) * 0.65) }))
        .filter((h) => h.sc > 0)
        .sort((a, b) => b.sc - a.sc);

      const artistRecords = (window.MusicStore.index || []).map((entry) => {
        const full = window.MusicStore.artists[String(entry.id)];
        return full || {
          id: entry.id,
          artist: entry.artist,
          genre: entry.genre,
          imageUrl: "",
          albums: [],
        };
      });

      const artistHits = artistRecords
        .map((a) => ({ kind: "artist", ref: a, sc: score(a.artist) * 1.25 }))
        .filter((h) => h.sc > 0)
        .sort((a, b) => b.sc - a.sc);

      const albumHits = [];
      for (const album of window.MusicStore.albumCache.values()) {
        const sc = score(album.album) * 1.15;
        if (sc > 0) {
          albumHits.push({
            kind: "album",
            ref: {
              artistId: album.artistId,
              albumId: album.id,
              artistName: album.artistName,
              albumName: album.album,
              coverUrl: album.coverUrl,
              year: album.year || "",
              songCount: album.songCount || album.songs?.length || 0,
            },
            sc,
          });
        }
      }
      albumHits.sort((a, b) => b.sc - a.sc);

      const playlistHits = (state.playlists || [])
        .map((p) => ({ kind: "playlist", ref: p, sc: score(p.name) * 1.1 }))
        .filter((h) => h.sc > 0)
        .sort((a, b) => b.sc - a.sc);

      const top = [artistHits[0], songHits[0], albumHits[0], playlistHits[0]].filter(Boolean).sort((a, b) => b.sc - a.sc)[0] || null;
      const without = (list) => list.filter((h) => !top || h.ref !== top.ref);

      return {
        top,
        songs: (top?.kind === "song" ? without(songHits) : songHits).slice(0, 5),
        artists: (top?.kind === "artist" ? without(artistHits) : artistHits).slice(0, 6),
        albums: (top?.kind === "album" ? without(albumHits) : albumHits).slice(0, 6),
        playlists: (top?.kind === "playlist" ? without(playlistHits) : playlistHits).slice(0, 3),
      };
    },

    // highlightText: original logic preserved.
    highlightText: (text, query) => {
      const escaped = this.escapeText(text);
      const needle = this.escapeText(query.trim());
      if (!needle) return escaped;
      const rx = new RegExp("(" + needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
      return escaped.replace(rx, '<mark class="sr-hl">$1</mark>');
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  openSearch(...args) {
    return this.controls.openSearch(...args);
  }
  closeSearch(...args) {
    return this.controls.closeSearch(...args);
  }
  async activateItem(...args) {
    return this.controls.activateItem(...args);
  }
  attachResultEvents(...args) {
    return this.events.attachResultEvents(...args);
  }
  bindKeyboard(...args) {
    return this.events.bindKeyboard(...args);
  }
  renderHero(...args) {
    return this.views.renderHero(...args);
  }
  songRow(...args) {
    return this.views.songRow(...args);
  }
  albumCard(...args) {
    return this.views.albumCard(...args);
  }
  artistCard(...args) {
    return this.views.artistCard(...args);
  }
  playlistRow(...args) {
    return this.views.playlistRow(...args);
  }
  renderDropdown(...args) {
    return this.views.renderDropdown(...args);
  }
  resetResults(...args) {
    return this.sync.resetResults(...args);
  }
  async updateDropdown(...args) {
    return this.sync.updateDropdown(...args);
  }
  getResultsEl(...args) {
    return this.utils.getResultsEl(...args);
  }
  collectHits(...args) {
    return this.utils.collectHits(...args);
  }
  highlightText(...args) {
    return this.utils.highlightText(...args);
  }
}

// ////////////////////////////////////////////////////////////////////////
// Right-click / long-press actions
// ////////////////////////////////////////////////////////////////////////
class ContextMenu {
  constructor() {
    this.el = null;
    this.init();
  }



  // CONTROLS: cohesive behavior and related operations.
  controls = {
    // init: original logic preserved.
    init: () => {
      document.addEventListener("click", () => this.hide());

      document.addEventListener("scroll", (e) => {
        if (this.el && this.el.contains(e.target)) return;
        this.hide();
      }, true);

      window.addEventListener("resize", () => this.hide());

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") this.hide();
      });
    },

    // show: original logic preserved.
    show: (x, y, data) => {
      this.hide();

      const menu = document.createElement("div");
      menu.id = "mybeats-context-menu";
      menu.className = "mb-context-menu";

      let items = "";
      if (data.songId) {
        const song = window.uiManager?.state?.getSongById(data.songId);
        if (song) {
          const isFav = window.uiManager.favorites.isSong(data.songId);
          items += `
          <span class="dropdownHeader">Song Options</span>
          <div class="mb-ctx-divider"></div>
            <button class="mb-ctx-item" data-ctx="play-song" data-id="${data.songId}"><i class='faudsb fa-circle-play'></i> Play</button>
            <button class="mb-ctx-item" data-ctx="fav-song" data-id="${data.songId}"><i class="fa-solid fa-heart ${isFav ? "liked-icon" : "not-liked-icon"}"></i> ${isFav ? "Remove from Favorites" : "Add to Favorites"}</button>
            <button class="mb-ctx-item" data-ctx="add-playlist" data-id="${data.songId}"><i class='faudsb fa-album-collection-circle-plus'></i> Add to Playlist</button>
          `;
        }
      }
      if (data.albumId && data.artistId) {
        items += `
          <span class="dropdownHeader">Album Options</span>
          <div class="mb-ctx-divider"></div>      
          <button class="mb-ctx-item" data-ctx="play-album" data-artist="${data.artistId}" data-album="${data.albumId}"><i class='faudsb fa-circle-play'></i> Play Album</button>
          <button class="mb-ctx-item" data-ctx="shuffle-album" data-artist="${data.artistId}" data-album="${data.albumId}"><i class='faudsb fa-shuffle'></i> Shuffle Album</button>
          <button class="mb-ctx-item" data-ctx="view-album" data-artist="${data.artistId}" data-album="${data.albumId}"><i class='faudsb fa-album-circle-user'></i> View Album</button>
        `;
      }
      if (data.artistId && !data.albumId) {
        items += `
          <span class="dropdownHeader">Artist Options</span>
          <div class="mb-ctx-divider"></div>
          <button class="mb-ctx-item" data-ctx="view-artist" data-artist="${data.artistId}"><i class='faudsb fa-square-user'></i> View Artist</button>
          <button class="mb-ctx-item" data-ctx="play-artist" data-artist="${data.artistId}"><i class='faudsb fa-circle-play'></i> Play Artist</button>
          <button class="mb-ctx-item" data-ctx="fav-artist" data-artist="${data.artistId}"><i class="fa-solid fa-heart not-liked-icon"></i> Favorite Artist</button>
        `;
      }
      if (data.playlistId) {
        items += `
          <span class="dropdownHeader">Playlist Options</span>
          <div class="mb-ctx-divider"></div>
          <button class="mb-ctx-item" data-ctx="play-playlist" data-playlist="${data.playlistId}"><i class='faudsb fa-circle-play'></i> Play Playlist</button>
          <button class="mb-ctx-item" data-ctx="shuffle-playlist" data-playlist="${data.playlistId}"><i class='faudsb fa-shuffle'></i> Shuffle Playlist</button>
          <button class="mb-ctx-item" data-ctx="edit-playlist" data-playlist="${data.playlistId}"><i class='faudsb fa-file-pen'></i> Edit Playlist</button>
        `;
      }
      if (!items) return;

      menu.innerHTML = items;
      document.body.appendChild(menu);
      this.el = menu;

      const margin = 8;
      const w = menu.offsetWidth;
      const h = menu.offsetHeight;
      let posX = x;
      let posY = y;

      if (posX + w > window.innerWidth - margin) posX = window.innerWidth - w - margin;
      if (posY + h > window.innerHeight - margin) posY = window.innerHeight - h - margin;
      if (posX < margin) posX = margin;
      if (posY < margin) posY = margin;

      menu.style.left = posX + "px";
      menu.style.top = posY + "px";

      requestAnimationFrame(() => {
        if (this.el === menu) menu.classList.add("mb-context-menu-visible");
      });

      menu.querySelectorAll(".mb-ctx-item").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          const action = btn.dataset.ctx;
          const id = btn.dataset.id;
          const artistId = btn.dataset.artist;
          const albumId = btn.dataset.album;
          const playlistId = btn.dataset.playlist;
          const state = window.uiManager?.state;

          switch (action) {
            case "play-song": { const song = state?.getSongById(id); if (song) window.uiManager.audioPlayer.playSong(song, null, true, "context"); break; }
            case "fav-song": { const song = state?.getSongById(id); if (song) window.uiManager.favorites.toggleSong(song); break; }
            case "add-playlist": { const song = state?.getSongById(id); if (song) window.favoritesPlaylists?.addToPlaylistModal?.(song); break; }
            case "play-album": { const q = await Utils.albumQueue(artistId, albumId); if (q.length) window.uiManager.audioPlayer.playSong(q[0], q, true, "album"); break; }
            case "shuffle-album": { const q = await Utils.albumQueue(artistId, albumId); if (q.length) { const sh = Utils.shuffle(q); window.uiManager.audioPlayer.playSong(sh[0], sh, true, "album"); } break; }
            case "view-album": window.uiManager.navigate("artist", artistId, albumId); break;
            case "view-artist": window.uiManager.navigate("artist", artistId); break;
            case "play-artist": {
              const artist = await window.MusicStore.loadArtist(artistId).catch(() => null);
              if (artist?.albums?.length) {
                const q = await Utils.albumQueue(artistId, artist.albums[0].id);
                if (q.length) window.uiManager.audioPlayer.playSong(q[0], q, true, "album");
              }
              break;
            }
            case "fav-artist": window.favoritesPlaylists?.toggleArtist?.(artistId); break;
            case "play-playlist": { const q = state?.buildPlaylistQueue(playlistId); if (q?.length) window.uiManager.audioPlayer.playSong(q[0], q, true, "playlist"); break; }
            case "shuffle-playlist": { const q = state?.buildPlaylistQueue(playlistId); if (q?.length) { const sh = Utils.shuffle(q); window.uiManager.audioPlayer.playSong(sh[0], sh, true, "playlist"); } break; }
            case "edit-playlist": window.uiManager.editPlaylist(playlistId); break;
          }
          this.hide();
        });
      });
    },

    // hide: original logic preserved.
    hide: () => {
      if (!this.el) return;
      const el = this.el;
      this.el = null;

      el.classList.remove("mb-context-menu-visible");

      const done = () => el.remove();
      el.addEventListener("transitionend", done, { once: true });
      setTimeout(done, 250);
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  init(...args) {
    return this.controls.init(...args);
  }
  show(...args) {
    return this.controls.show(...args);
  }
  hide(...args) {
    return this.controls.hide(...args);
  }
}

window.AppListeners = AppListeners;
window.ContentEvents = ContentEvents;
window.ContextMenu = ContextMenu;
window.OfflineCache = OfflineCache;
window.Search = Search;
window.UIManager = UIManager;
