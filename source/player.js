const AUDIO_CDN_BASE = "https://pub-54216af4fb1549ff95a6cb5f8d63fe2d.r2.dev";

class PlayerState {
  constructor() {
    this.currentSong = null;
    this.queue = [];
    this.queueIndex = -1;
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 0;
    this.volume = Config.VOLUME.default;
    this.isMuted = false;
    this.playbackRate = 1;
    this.repeatMode = "off";
    this.isShuffled = false;
    this.recentlyPlayed = [];
    this.isDrawerOpen = false;
    this.isQueueOpen = false;
    this.isLyricsOpen = false;
    this.isVideoOpen = false;
    this.videoInfo = null;
    this.sleepTimerEndsAt = null;
    this.sleepTimerId = null;
    this.sleepTimerTrackEnd = false;
    this.audioError = null;
    this.pendingDeepLinkSong = null;

    this.favoriteSongs = [];
    this.favoriteArtists = [];
    this.favoriteAlbums = [];
    this.favoritePlaylists = [];

    this.playlists = [];
    this.enrichedLibrary = [];

    this.favoritesTab = "songs";
    this.selectedPlaylistName = null;
    this.selectedPlaylistId = null;
    this.isCreatingPlaylist = false;
    this.editingPlaylistId = null;

    this.artistId = null;
    this.selectedAlbumId = null;
    this.artistPageName = null;
    this.selectedAlbumName = null;

    this.currentPage = "home";
    this.isSearchOpen = false;
    this.searchQuery = "";
    this.is404 = false;

    this.persistHandler = null;
    this.playCounts = new Map();
    this.recentCache = [];
    this.originalQueue = null;
    this.lastVolume = 1;
  }

  getSongById(id) {
    if (!window.MusicStore) return null;
    return window.MusicStore.songCache.get(String(id)) || null;
  }

  getArtistById(id) {
    if (!window.MusicStore) return null;
    const sid = String(id);
    return window.MusicStore.artists[sid] || window.MusicStore.indexById?.get(sid) || null;
  }

  getAlbumById(id) {
    if (!window.MusicStore) return null;
    return window.MusicStore.albumCache.get(String(id)) || null;
  }

  getAllSongs() {
    if (!window.MusicStore) return [];
    return Array.from(window.MusicStore.songCache.values());
  }

  buildPlaylistQueue(playlistId) {
    const playlist = this.playlists.find((p) => String(p.id) === String(playlistId));
    if (!playlist) return [];
    return playlist.songs.map((id) => this.getSongById(id)).filter(Boolean);
  }

  getPlayCount(songId) {
    return this.playCounts.get(String(songId)) || 0;
  }

  getMostPlayed(limit = 10) {
    const entries = [...this.playCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
    return entries.map(([id]) => this.getSongById(id)).filter(Boolean);
  }

  formatTime(seconds) {
    return Utils.fmtTime(seconds);
  }

  persist() {
    if (this.persistHandler) this.persistHandler.save();
  }

  showToast(message, type = "info", duration) {
    window.popups?.toast({ message, type, duration });
  }

  modalOpen(content) {
    window.popups?.modal({ content, closable: true, autoClose: false });
  }

  modalClose() {
    window.popups?.closeType("modal");
  }
}

class AudioEngine {
  constructor(state) {
    this.state = state;
    this.audio =
      document.getElementById("global-audio") || document.querySelector("audio") || new Audio();
    this.audio.preload = "metadata";
    this.audio.volume = state.volume;
    this.audio.playbackRate = state.playbackRate;

    this.mediaSessionManager = null;
    this.listeners = {};
    this.sourceCandidates = [];
    this.sourceIndex = 0;
    this.autoplayPending = false;

    if (!this.state.playCounts) this.state.playCounts = new Map();
    if (!this.state.originalQueue) this.state.originalQueue = null;

    this.init();
  }


















  get currentTime() {
    return this.audio.currentTime;
  }

  set currentTime(val) {
    this.audio.currentTime = val;
  }

  get duration() {
    return this.audio.duration;
  }

  set duration(val) {
    this.state.duration = val;
  }
  // LIFECYCLE: cohesive behavior and related operations.
  lifecycle = {
    // init: original logic preserved.
    init: () => {
      this.audio.addEventListener("loadstart", () => {
        this.state.duration = 0;
        this.state.currentTime = 0;
      });

      this.audio.addEventListener("play", () => {
        this.state.isPlaying = true;
        this.autoplayPending = false;
        this.emit("play");
      });

      this.audio.addEventListener("pause", () => {
        this.state.isPlaying = false;
        this.emit("pause");
      });

      this.audio.addEventListener("ended", () => {
        this.emit("ended");
        this.handleEnded();
      });

      this.audio.addEventListener("timeupdate", () => {
        this.state.currentTime = this.audio.currentTime;
        this.emit("timeupdate");
      });

      this.audio.addEventListener("loadedmetadata", () => {
        this.state.duration = this.audio.duration;
        this.emit("loadedmetadata");
      });

      this.audio.addEventListener("error", () => {
        if (this.sourceIndex < this.sourceCandidates.length - 1) {
          this.sourceIndex++;
          this.audio.src = this.sourceCandidates[this.sourceIndex];
          this.audio.load();
          if (this.autoplayPending) this.audio.play().catch(() => {});
          return;
        }

        this.autoplayPending = false;
        this.state.audioError = this.state.currentSong ? this.state.currentSong.id : null;
        this.emit("error");
      });

      this.audio.addEventListener("ratechange", () => {
        this.state.playbackRate = this.audio.playbackRate;
        this.emit("ratechange");
      });
    },

    // restorePlaybackState: original logic preserved.
    restorePlaybackState: async (song, queue, time, wasPlaying) => {
      if (!song) return;

      let hydrated = window.MusicStore?.songCache?.get(String(song.id)) || null;
      if (!hydrated && song.artistId && song.albumId) {
        await window.MusicStore.loadAlbum(song.artistId, song.albumId).catch(() => null);
        hydrated = window.MusicStore?.songCache?.get(String(song.id)) || null;
      }

      const record = hydrated || song;
      const sources = Array.isArray(record.sources) ? record.sources : [];
      this.sourceCandidates = sources.map((s) => s && s.src).filter(Boolean);
      this.sourceIndex = 0;

      this.state.currentSong = record;
      this.state.queue = queue || [record];
      this.state.queueIndex = (this.state.queue || []).findIndex(
        (s) => String(s.id) === String(record.id)
      );
      if (this.state.queueIndex < 0) this.state.queueIndex = 0;

      this.autoplayPending = !!wasPlaying;

      if (!this.sourceCandidates.length) {
        this.state.audioError = record.id || null;
        return;
      }

      this.audio.src = this.sourceCandidates[0];
      this.audio.load();
      if (time) {
        const applySeek = () => {
          try { this.audio.currentTime = time; } catch (e) {}
          this.audio.removeEventListener("loadedmetadata", applySeek);
        };
        this.audio.addEventListener("loadedmetadata", applySeek);
      }
      if (wasPlaying) this.audio.play().catch(() => {});

      const enriched = this.state.getSongById(record.id) || record;
      this.mediaSessionManager?.updateMetadata(enriched);
    },
  };

  // CONTROLS: cohesive behavior and related operations.
  controls = {
    // playSong: original logic preserved.
    playSong: (song, queue = null, autoplay = true, source = null) => {
      if (!song) return;

      if (queue && queue.length) {
        this.state.queue = queue;
        this.state.queueIndex = queue.findIndex((s) => String(s.id) === String(song.id));
        if (this.state.queueIndex === -1) this.state.queueIndex = 0;
      } else {
        this.state.queue = [song];
        this.state.queueIndex = 0;
      }

      this.state.currentSong = song;
      this.state.audioError = null;
      this.state.duration = 0;

      const sources = Array.isArray(song.sources) ? song.sources : [];
      this.sourceCandidates = sources.map((s) => s && s.src).filter(Boolean);

      if (!this.sourceCandidates.length) {
        console.error("Cannot play song: no sources available.");
        this.state.audioError = song.id || null;
        this.emit("error");
        return;
      }

      this.sourceIndex = 0;
      this.autoplayPending = !!autoplay;

      this.audio.src = this.sourceCandidates[0];
      this.audio.load();
      if (autoplay) this.audio.play().catch((err) => console.warn("Playback failed:", err));

      this.trackRecently(song);
      this.trackPlayCount(song.id);

      const enriched = this.state.getSongById(song.id) || song;
      this.mediaSessionManager?.updateMetadata(enriched);
      this.emit("songchange", { song, source });

      if (this.state.isDrawerOpen) window.uiManager?.updateFullPlayer();
    },

    // togglePlay: original logic preserved.
    togglePlay: () => {
      if (!this.state.currentSong) return;

      if (this.state.isVideoOpen) {
        window.uiManager?.videoController?.toggleVideoPlayback?.();
        return;
      }

      if (this.audio.paused) this.audio.play().catch(() => {});
      else this.audio.pause();
    },

    // skipForward: original logic preserved.
    skipForward: () => {
      if (!this.state.queue.length) return;

      let nextIndex = this.state.queueIndex + 1;
      if (nextIndex >= this.state.queue.length) {
        if (this.state.repeatMode === "all") nextIndex = 0;
        else return;
      }

      this.state.queueIndex = nextIndex;
      this.playSong(this.state.queue[nextIndex]);
    },

    // skipBack: original logic preserved.
    skipBack: () => {
      if (!this.state.queue.length) return;

      let prevIndex = this.state.queueIndex - 1;
      if (prevIndex < 0) {
        if (this.state.repeatMode === "all") prevIndex = this.state.queue.length - 1;
        else prevIndex = 0;
      }

      this.state.queueIndex = prevIndex;
      this.playSong(this.state.queue[prevIndex]);
    },

    // setVolume: original logic preserved.
    setVolume: (vol) => {
      this.state.volume = Utils.clamp(vol, 0, 1);
      this.audio.volume = this.state.volume;
      this.state.isMuted = this.state.volume === 0;
      this.emit("volumechange");
    },

    // toggleMute: original logic preserved.
    toggleMute: () => {
      if (!this.state.isMuted) {
        this.state.lastVolume = this.state.volume > 0 ? this.state.volume : this.state.lastVolume || 1;
        this.state.isMuted = true;
        this.audio.volume = 0;
      } else {
        this.state.isMuted = false;
        this.audio.volume = this.state.lastVolume || this.state.volume || 1;
        this.state.volume = this.audio.volume;
      }
      this.emit("volumechange");
    },

    // toggleShuffle: original logic preserved.
    toggleShuffle: () => {
      this.state.isShuffled = !this.state.isShuffled;

      if (this.state.isShuffled) {
        if (!this.state.originalQueue) this.state.originalQueue = [...this.state.queue];

        const current = this.state.queue[this.state.queueIndex];
        const rest = this.state.queue.filter((_, i) => i !== this.state.queueIndex);
        const shuffledRest = Utils.shuffle(rest);

        this.state.queue = [current, ...shuffledRest];
        this.state.queueIndex = 0;
      } else {
        if (this.state.originalQueue) {
          const currentSong = this.state.currentSong;
          this.state.queue = [...this.state.originalQueue];
          this.state.queueIndex = this.state.queue.findIndex((s) => s.id === currentSong?.id);
          this.state.originalQueue = null;
        }
      }

      this.emit("shufflechange");
    },

    // cycleRepeat: original logic preserved.
    cycleRepeat: () => {
      const modes = ["off", "all", "one"];
      const idx = modes.indexOf(this.state.repeatMode);
      this.state.repeatMode = modes[(idx + 1) % modes.length];
      this.emit("repeatchange");
      this.audio.loop = this.state.repeatMode === "one";
    },
  };

  // EVENTS: cohesive behavior and related operations.
  events = {
    // on: original logic preserved.
    on: (event, cb) => {
      if (!this.listeners[event]) this.listeners[event] = [];
      this.listeners[event].push(cb);
    },

    // off: original logic preserved.
    off: (event, cb) => {
      if (this.listeners[event]) {
        this.listeners[event] = this.listeners[event].filter((f) => f !== cb);
      }
    },

    // emit: original logic preserved.
    emit: (event, data) => {
      (this.listeners[event] || []).forEach((cb) => cb(data));
    },

    // handleEnded: original logic preserved.
    handleEnded: () => {
      if (this.state.repeatMode === "one") {
        this.audio.currentTime = 0;
        this.audio.play().catch(() => {});
        return;
      }

      if (this.state.queueIndex < this.state.queue.length - 1) {
        this.skipForward();
      } else if (this.state.repeatMode === "all") {
        this.state.queueIndex = 0;
        this.playSong(this.state.queue[0]);
      } else {
        this.state.isPlaying = false;
        this.emit("queueend");
      }
    },
  };

  // SYNC: cohesive behavior and related operations.
  sync = {
    // setMediaSessionManager: original logic preserved.
    setMediaSessionManager: (manager) => {
      this.mediaSessionManager = manager;
    },
  };

  // HISTORY: cohesive behavior and related operations.
  history = {
    // trackRecently: original logic preserved.
    trackRecently: (song) => {
      const id = song.id;
      const existing = this.state.recentlyPlayed.find((s) => String(s.id) === String(id));
      if (existing) {
        this.state.recentlyPlayed.splice(this.state.recentlyPlayed.indexOf(existing), 1);
      }
      this.state.recentlyPlayed.unshift(song);
      if (this.state.recentlyPlayed.length > Config.QUEUE.recentMax) {
        this.state.recentlyPlayed.length = Config.QUEUE.recentMax;
      }
      window.dispatchEvent(
        new CustomEvent("mybeats:recently-played", { detail: { song } })
      );
    },

    // trackPlayCount: original logic preserved.
    trackPlayCount: (songId) => {
      const sid = String(songId);
      this.state.playCounts.set(sid, (this.state.playCounts.get(sid) || 0) + 1);
      window.dispatchEvent(new CustomEvent("mybeats:play-counts"));
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  init(...args) {
    return this.lifecycle.init(...args);
  }
  async restorePlaybackState(...args) {
    return this.lifecycle.restorePlaybackState(...args);
  }
  playSong(...args) {
    return this.controls.playSong(...args);
  }
  togglePlay(...args) {
    return this.controls.togglePlay(...args);
  }
  skipForward(...args) {
    return this.controls.skipForward(...args);
  }
  skipBack(...args) {
    return this.controls.skipBack(...args);
  }
  setVolume(...args) {
    return this.controls.setVolume(...args);
  }
  toggleMute(...args) {
    return this.controls.toggleMute(...args);
  }
  toggleShuffle(...args) {
    return this.controls.toggleShuffle(...args);
  }
  cycleRepeat(...args) {
    return this.controls.cycleRepeat(...args);
  }
  on(...args) {
    return this.events.on(...args);
  }
  off(...args) {
    return this.events.off(...args);
  }
  emit(...args) {
    return this.events.emit(...args);
  }
  handleEnded(...args) {
    return this.events.handleEnded(...args);
  }
  setMediaSessionManager(...args) {
    return this.sync.setMediaSessionManager(...args);
  }
  trackRecently(...args) {
    return this.history.trackRecently(...args);
  }
  trackPlayCount(...args) {
    return this.history.trackPlayCount(...args);
  }
}

// ////////////////////////////////////////////////////////////////////////
// Android Media Session API
// ////////////////////////////////////////////////////////////////////////
const MEDIA_SESSION_LOG_PREFIX = "[MediaSession]";
const MEDIA_SESSION_ARTWORK_SIZES = ["160", "320", "640"];
const MEDIA_SESSION_DEFAULT_SEEK_OFFSET = 10;
const MEDIA_SESSION_POSITION_THROTTLE_MS = 1000;

class MediaSessionManager {
  constructor(state, audioPlayer) {
    this.state = state;
    this.audioPlayer = audioPlayer;
    this.audio = audioPlayer.audio;

    this.supported = this.isSupported();
    this.pendingMetadata = null;
    this.lastPositionPush = 0;

    this.onPlay = () => {
      this.updatePlaybackState();
      this.updatePositionState();
      this.reapplyMetadata();
    };

    this.onPause = () => {
      this.updatePlaybackState();
      this.updatePositionState();
    };

    this.onEnded = () => this.updatePlaybackState();

    this.onTimeUpdate = () => {
      const now = performance.now();
      if (now - this.lastPositionPush < MEDIA_SESSION_POSITION_THROTTLE_MS) return;
      this.lastPositionPush = now;
      this.updatePositionState();
    };

    this.onLoadedMetadata = () => {
      this.updatePositionState();
      this.reapplyMetadata();
    };

    this.onDurationChange = () => this.updatePositionState();
    this.onSeeked = () => this.updatePositionState();
    this.onRateChange = () => this.updatePositionState();

    this.onVisibilityChange = () => {
      if (document.visibilityState === "visible") this.updatePositionState();
    };

    this.audioListeners = [
      ["play", this.onPlay],
      ["pause", this.onPause],
      ["ended", this.onEnded],
      ["timeupdate", this.onTimeUpdate],
      ["loadedmetadata", this.onLoadedMetadata],
      ["durationchange", this.onDurationChange],
      ["seeked", this.onSeeked],
      ["ratechange", this.onRateChange],
    ];

    if (!this.supported) {
      console.warn(`${MEDIA_SESSION_LOG_PREFIX} API not supported in this browser`);
      return;
    }

    this.setupActions();
    this.attachAudio();
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }





  // SYNC: cohesive behavior and related operations.
  sync = {
    // updatePlaybackState: original logic preserved.
    updatePlaybackState: () => {
      if (!this.supported) return;
      navigator.mediaSession.playbackState = this.audio.paused ? "paused" : "playing";
    },

    // updatePositionState: original logic preserved.
    updatePositionState: () => {
      if (!this.supported) return;
      if (!("setPositionState" in navigator.mediaSession)) return;

      const duration = this.audio.duration;
      const position = this.audio.currentTime;
      const rate = this.audio.playbackRate;

      if (!this.isValidPosition(duration, position, rate)) return;

      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: rate,
          position: Math.min(position, duration),
        });
      } catch (err) {
        console.warn(`${MEDIA_SESSION_LOG_PREFIX} setPositionState failed:`, err);
      }
    },

    // seekTo: original logic preserved.
    seekTo: (position) => {
      const duration = this.audio.duration;
      if (!Number.isFinite(duration)) return;
      this.audio.currentTime = Math.min(duration, Math.max(0, position));
    },
  };

  // METADATA: cohesive behavior and related operations.
  metadata = {
    // imageCompiler: original logic preserved.
    imageCompiler: (artwork) => {
      if (!artwork) return [];
      if (typeof artwork !== "object") return [];

      return MEDIA_SESSION_ARTWORK_SIZES.map((size) => {
        const src = artwork[size];
        if (!src) return null;
        return { src, sizes: `${size}x${size}` };
      }).filter(Boolean);
    },

    // buildMetadata: original logic preserved.
    buildMetadata: (song) => {
      return {
        title: song.title || song.name || "Unknown Title",
        artist: song.artist || song.artistName || "Unknown Artist",
        album: song.album || song.albumName || "",
        artwork: this.imageCompiler(song.artwork),
      };
    },

    // reapplyMetadata: original logic preserved.
    reapplyMetadata: () => {
      if (!this.supported || !this.pendingMetadata) return;
      if (navigator.mediaSession.metadata) return;

      try {
        navigator.mediaSession.metadata = new MediaMetadata(this.pendingMetadata);
      } catch (err) {
        console.warn(`${MEDIA_SESSION_LOG_PREFIX} Re-apply failed:`, err);
      }
    },

    // updateMetadata: original logic preserved.
    updateMetadata: (songData) => {
      if (!this.supported) return;

      if (!songData) {
        this.clearMetadata();
        return;
      }

      const song = this.resolveSong(songData);
      const metadata = this.buildMetadata(song);
      this.pendingMetadata = metadata;

      try {
        navigator.mediaSession.metadata = new MediaMetadata(metadata);
      } catch (err) {
        console.warn(`${MEDIA_SESSION_LOG_PREFIX} Metadata with artwork failed:`, err);

        try {
          const fallbackMetadata = {
            title: metadata.title,
            artist: metadata.artist,
            album: metadata.album,
          };
          navigator.mediaSession.metadata = new MediaMetadata(fallbackMetadata);
          this.pendingMetadata = { ...fallbackMetadata, artwork: [] };
        } catch (fallbackErr) {
          console.error(`${MEDIA_SESSION_LOG_PREFIX} Metadata failed entirely:`, fallbackErr);
          return;
        }
      }

      this.updatePlaybackState();
      this.updatePositionState();
    },

    // clearMetadata: original logic preserved.
    clearMetadata: () => {
      if (!this.supported) return;

      this.pendingMetadata = null;
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";

      if (!("setPositionState" in navigator.mediaSession)) return;

      try {
        navigator.mediaSession.setPositionState();
      } catch (err) {
        console.warn(`${MEDIA_SESSION_LOG_PREFIX} clearMetadata setPositionState failed:`, err);
      }
    },
  };

  // UTILS: cohesive behavior and related operations.
  utils = {
    // isSupported: original logic preserved.
    isSupported: () => {
      return (
        typeof navigator !== "undefined" &&
        "mediaSession" in navigator &&
        typeof window !== "undefined" &&
        typeof window.MediaMetadata === "function"
      );
    },

    // isValidPosition: original logic preserved.
    isValidPosition: (duration, position, rate) => {
      return (
        Number.isFinite(duration) &&
        duration > 0 &&
        Number.isFinite(position) &&
        position >= 0 &&
        Number.isFinite(rate) &&
        rate > 0
      );
    },

    // detectMimeType: original logic preserved.
    detectMimeType: (url) => {
      const path = url.split("?")[0].split("#")[0].toLowerCase();

      if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
      if (path.endsWith(".png")) return "image/png";
      if (path.endsWith(".webp")) return "image/webp";
      if (path.endsWith(".avif")) return "image/avif";
      if (path.endsWith(".gif")) return "image/gif";
      if (path.endsWith(".svg")) return "image/svg+xml";

      return null;
    },

    // resolveSong: original logic preserved.
    resolveSong: (song) => {
      if (song.title && song.artist && song.artwork) return song;
      const enriched = this.state?.getSongById?.(song.id);
      return enriched ? { ...song, ...enriched } : song;
    },
  };

  // EVENTS: cohesive behavior and related operations.
  events = {
    // setupActions: original logic preserved.
    setupActions: () => {
      const ms = navigator.mediaSession;
      if (!ms) return;

      const safeHandler = (action, handler) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          console.warn(`${MEDIA_SESSION_LOG_PREFIX} Action not supported:`, action);
        }
      };

      const seekBy = (delta) => {
        this.seekTo(this.audio.currentTime + delta);
      };

      safeHandler("play", () => this.audioPlayer.togglePlay?.());
      safeHandler("pause", () => this.audioPlayer.togglePlay?.());
      safeHandler("previoustrack", () => this.audioPlayer.skipBack?.());
      safeHandler("nexttrack", () => this.audioPlayer.skipForward?.());

      safeHandler("seekbackward", (details) => {
        const offset = details?.seekOffset ?? MEDIA_SESSION_DEFAULT_SEEK_OFFSET;
        seekBy(-offset);
      });

      safeHandler("seekforward", (details) => {
        const offset = details?.seekOffset ?? MEDIA_SESSION_DEFAULT_SEEK_OFFSET;
        seekBy(offset);
      });

      safeHandler("seekto", (details) => {
        if (details?.seekTime == null) return;
        this.seekTo(details.seekTime);
      });

      safeHandler("stop", () => {
        this.audio.pause();
        this.audio.currentTime = 0;
        this.state.isPlaying = false;
        this.clearMetadata();
      });
    },

    // attachAudio: original logic preserved.
    attachAudio: () => {
      for (const [eventName, handler] of this.audioListeners) {
        this.audio.addEventListener(eventName, handler);
      }
    },

    // detachAudio: original logic preserved.
    detachAudio: () => {
      for (const [eventName, handler] of this.audioListeners) {
        this.audio.removeEventListener(eventName, handler);
      }
    },
  };

  // LIFECYCLE: cohesive behavior and related operations.
  lifecycle = {
    // destroy: original logic preserved.
    destroy: () => {
      if (!this.supported) return;

      this.detachAudio();
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
      this.clearMetadata();
    },
  };

  // Compatibility: flat method names still delegate to their original implementations.
  updatePlaybackState(...args) {
    return this.sync.updatePlaybackState(...args);
  }
  updatePositionState(...args) {
    return this.sync.updatePositionState(...args);
  }
  seekTo(...args) {
    return this.sync.seekTo(...args);
  }
  imageCompiler(...args) {
    return this.metadata.imageCompiler(...args);
  }
  buildMetadata(...args) {
    return this.metadata.buildMetadata(...args);
  }
  reapplyMetadata(...args) {
    return this.metadata.reapplyMetadata(...args);
  }
  updateMetadata(...args) {
    return this.metadata.updateMetadata(...args);
  }
  clearMetadata(...args) {
    return this.metadata.clearMetadata(...args);
  }
  isSupported(...args) {
    return this.utils.isSupported(...args);
  }
  isValidPosition(...args) {
    return this.utils.isValidPosition(...args);
  }
  detectMimeType(...args) {
    return this.utils.detectMimeType(...args);
  }
  resolveSong(...args) {
    return this.utils.resolveSong(...args);
  }
  setupActions(...args) {
    return this.events.setupActions(...args);
  }
  attachAudio(...args) {
    return this.events.attachAudio(...args);
  }
  detachAudio(...args) {
    return this.events.detachAudio(...args);
  }
  destroy(...args) {
    return this.lifecycle.destroy(...args);
  }
}

class PlayerManager {
  constructor(ui) {
    this.ui = ui;
    this.coverBufferVisible = false;
    this.sleepBadgeTimer = null;
    this.dragQueueIdx = null;
    this.rafId = null;
    this.eventsBound = false;
    this.videoKeyBound = false;
  }




































  // EVENTS — operations grouped by responsibility.
  events = {
    // bindAudioEvents — original method implementation.
    bindAudioEvents: () => {
      if (this.eventsBound) return;

      const ap = this.ui.audioPlayer;
      if (!ap) return;
      this.eventsBound = true;

      ap.on("play", () => {
        this.setPlayingUI(true);
        this.startProgressLoop();
      });

      ap.on("pause", () => {
        this.setPlayingUI(false);
        this.stopProgressLoop();
      });

      ap.on("timeupdate", () => this.updateProgressOnly());
      ap.on("loadedmetadata", () => this.updateProgressOnly());
      ap.on("durationchange", () => this.updateProgressOnly());

      ap.on("songchange", () => {
        this.ui.videoController?.onSongChange?.();
        this.renderMiniPlayer();
        if (this.ui.state.isDrawerOpen) this.renderFullPlayer();
        this.updateProgressOnly();
      });

      ap.on("error", () => {
        this.applyPlaybackErrorState();
        this.hideCoverBuffer();
      });

      ap.on("volumechange", () => this.updateProgressOnly());

      this.setPlayingUI(!!this.ui.state.isPlaying);
      this.updateProgressOnly();
      if (this.ui.state.isPlaying) this.startProgressLoop();
    },

    // attachFullPlayerEvents — original method implementation.
    attachFullPlayerEvents: () => {
      const song = this.ui.state.currentSong;

      document
        .getElementById("close-drawer")
        ?.addEventListener("click", () => this.ui.closePlayerDrawer());
      document
        .getElementById("player-drawer-overlay")
        ?.addEventListener("click", () => this.ui.closePlayerDrawer());
      document.getElementById("queue-toggle")?.addEventListener("click", () => this.toggleQueue());
      document.getElementById("close-queue")?.addEventListener("click", () => this.closeQueue());
      document.getElementById("queue-clear")?.addEventListener("click", () => this.clearQueue());
      document
        .getElementById("queue-save-playlist")
        ?.addEventListener("click", () => this.saveQueueAsPlaylist());

      if (song) {
        document
          .getElementById("play-pause-drawer")
          ?.addEventListener("click", () => this.ui.audioPlayer.togglePlay());
        document.getElementById("prev-btn")?.addEventListener("click", () => this.ui.audioPlayer.skipBack());
        document.getElementById("next-btn")?.addEventListener("click", () => this.ui.audioPlayer.skipForward());
        document
          .getElementById("shuffle-btn")
          ?.addEventListener("click", () => this.ui.audioPlayer.toggleShuffle());
        document.getElementById("share-btn")?.addEventListener("click", () => this.toggleShare());
        document.getElementById("speed-btn")?.addEventListener("click", () => this.cycleSpeed());
        document.getElementById("sleep-btn")?.addEventListener("click", () => this.toggleSleepTimer());
        document
          .getElementById("album-wrapper")
          ?.addEventListener("click", () => this.ui.audioPlayer.togglePlay());
        document.getElementById("lyrics-overlay")?.addEventListener("click", () => this.toggleLyrics());

        document.getElementById("progress-container")?.addEventListener("click", (e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          this.ui.audioPlayer.audio.currentTime =
            ((e.clientX - rect.left) / rect.width) * this.ui.state.duration;
        });

        const likeBtn = document.getElementById("like-btn");
        if (likeBtn) {
          likeBtn.dataset.favSong = song.id;
          window.heartManager?.bindAll(document.getElementById("full-player-drawer") || document);
        }

        const drawer = document.getElementById("full-player-drawer");
        let touchStartX = 0;
        let touchStartY = 0;
        let touchStartTime = 0;

        drawer.addEventListener(
          "touchstart",
          (e) => {
            const t = e.changedTouches[0];
            touchStartX = t.screenX;
            touchStartY = t.screenY;
            touchStartTime = performance.now();
          },
          { passive: true }
        );

        drawer.addEventListener(
          "touchend",
          (e) => {
            const t = e.changedTouches[0];
            const dx = t.screenX - touchStartX;
            const dy = t.screenY - touchStartY;
            const dt = performance.now() - touchStartTime;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            if (absDx > absDy && absDx > 50) {
              const velocity = absDx / dt;
              if (velocity > 0.4 || absDx > 120) {
                dx > 0 ? this.ui.audioPlayer.skipBack() : this.ui.audioPlayer.skipForward();
              }
              return;
            }

            if (dy < -80 && absDy > absDx) {
              this.openQueue();
              return;
            }

            if (dy > 80 && absDy > absDx && touchStartY < drawer.getBoundingClientRect().top + 120) {
              this.ui.closePlayerDrawer();
            }
          },
          { passive: true }
        );

        this.attachVideoControls();
      }

      this.ui.contentEvents.attachHeartEvents();
      this.applyPlaybackErrorState();
      this.updateSleepBadge();
    },

    // attachVideoControls — original method implementation.
    attachVideoControls: () => {
      const drawer = document.getElementById("full-player-drawer");
      if (!drawer) return;

      const btn = drawer.querySelector("#video-btn");
      if (btn && !btn.videoBound) {
        btn.videoBound = true;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.ui.videoController?.toggle();
        });
      }

      const wrapper = drawer.querySelector("#album-wrapper");
      if (wrapper && !wrapper.videoLongPressBound) {
        wrapper.videoLongPressBound = true;

        let pressTimer = null;
        let longPressFired = false;

        const start = (e) => {
          if (this.ui.state.isVideoOpen) return;
          if (e.button != null && e.button !== 0) return;
          longPressFired = false;
          pressTimer = setTimeout(() => {
            longPressFired = true;
            if (navigator.vibrate) {
              try {
                navigator.vibrate(15);
              } catch {}
            }
            this.ui.videoController?.toggle();
          }, 550);
        };

        const cancel = () => {
          if (pressTimer) {
            clearTimeout(pressTimer);
            pressTimer = null;
          }
        };

        wrapper.addEventListener("pointerdown", start, { passive: true });
        wrapper.addEventListener("pointerup", cancel);
        wrapper.addEventListener("pointercancel", cancel);
        wrapper.addEventListener("pointerleave", cancel);

        wrapper.addEventListener(
          "click",
          (e) => {
            if (longPressFired) {
              e.stopImmediatePropagation();
              e.preventDefault();
              longPressFired = false;
            }
          },
          true
        );
      }

      if (!this.videoKeyBound) {
        this.videoKeyBound = true;
        this.onVideoKey = (e) => {
          const tag = ((e.target && e.target.tagName) || "").toUpperCase();
          if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
          if (e.ctrlKey || e.metaKey || e.altKey) return;

          if (e.code === "KeyV" && this.ui.state.isDrawerOpen) {
            e.preventDefault();
            e.stopPropagation();
            this.ui.videoController?.toggle();
            return;
          }

          if (e.code === "Space" && this.ui.state.isVideoOpen) {
            e.preventDefault();
            e.stopPropagation();
            this.ui.videoController?.toggleVideoPlayback();
          }
        };
        window.addEventListener("keydown", this.onVideoKey, true);
      }

      const host = drawer.querySelector(".yt-player-host");
      if (host && !host.videoSwipeBound) {
        host.videoSwipeBound = true;

        let sx = 0;
        let sy = 0;
        let st = 0;

        host.addEventListener(
          "touchstart",
          (e) => {
            const t = e.changedTouches[0];
            sx = t.screenX;
            sy = t.screenY;
            st = performance.now();
          },
          { passive: true }
        );

        host.addEventListener(
          "touchend",
          (e) => {
            const t = e.changedTouches[0];
            const dx = t.screenX - sx;
            const dy = t.screenY - sy;
            const dt = performance.now() - st;

            if (dy > 90 && Math.abs(dy) > Math.abs(dx) && dy / Math.max(dt, 1) > 0.35) {
              e.stopPropagation();
              e.preventDefault();
              this.ui.videoController?.close();
            }
          },
          { passive: true }
        );
      }

      this.renderVideoInfo(drawer);
      this.ui.videoController?.updateDrawerUI?.();
    },
  };

  // CONTROLS — operations grouped by responsibility.
  controls = {
    // openDrawer — original method implementation.
    openDrawer: () => {
      this.ui.state.isDrawerOpen = true;
      document.getElementById("player-drawer-overlay").classList.add("open");
      this.renderFullPlayer();
    },

    // closeDrawer — original method implementation.
    closeDrawer: () => {
      if (this.ui.state.isVideoOpen) this.ui.videoController?.close({ resumeAudio: false });

      this.ui.state.isDrawerOpen = false;
      this.ui.state.isQueueOpen = false;
      this.ui.state.isLyricsOpen = false;

      document.getElementById("player-drawer-overlay").classList.remove("open");

      const drawer = document.getElementById("full-player-drawer");
      if (drawer) {
        drawer.classList.remove("open");
        setTimeout(() => drawer.remove(), 500);
      }
    },

    // toggleQueue — original method implementation.
    toggleQueue: () => {
      this.ui.state.isQueueOpen = !this.ui.state.isQueueOpen;
      document.getElementById("queue-modal")?.classList.toggle("open", this.ui.state.isQueueOpen);
      if (this.ui.state.isQueueOpen) this.renderQueueList();
    },

    // openQueue — original method implementation.
    openQueue: () => {
      if (this.ui.state.isQueueOpen) return;
      this.ui.state.isQueueOpen = true;
      document.getElementById("queue-modal")?.classList.add("open");
      this.renderQueueList();
    },

    // closeQueue — original method implementation.
    closeQueue: () => {
      this.ui.state.isQueueOpen = false;
      document.getElementById("queue-modal")?.classList.remove("open");
    },

    // toggleLyrics — original method implementation.
    toggleLyrics: () => {
      this.ui.state.isLyricsOpen = !this.ui.state.isLyricsOpen;
      document
        .getElementById("lyrics-overlay")
        ?.classList.toggle("visible", this.ui.state.isLyricsOpen);
    },

    // toggleShare — original method implementation.
    toggleShare: () => {
      const song = this.ui.state.currentSong;
      if (!song) return;

      const url = `${window.location.origin}/artist/${song.artistId}/album/${song.albumId}?song=${song.id}`;
      if (navigator.share) {
        navigator
          .share({ title: song.title, text: `Listen to ${song.title} by ${song.artist}`, url })
          .catch(() => {});
      } else {
        navigator.clipboard
          ?.writeText(url)
          .then(() => this.ui.state.showToast("Link copied to clipboard"));
      }
    },

    // cycleSpeed — original method implementation.
    cycleSpeed: () => {
      const speeds = [0.5, 1, 1.5, 2];
      const idx = (speeds.indexOf(this.ui.state.playbackRate) + 1) % speeds.length;
      this.ui.state.playbackRate = speeds[idx];
      this.ui.audioPlayer.audio.playbackRate = this.ui.state.playbackRate;

      const btn = document.getElementById("speed-btn");
      if (btn) {
        btn.textContent = this.ui.state.playbackRate + "x";
        btn.classList.toggle("active", this.ui.state.playbackRate !== 1);
      }
    },

    // toggleSleepTimer — original method implementation.
    toggleSleepTimer: () => {
      this.openSleepMenu();
    },

    // openSleepMenu — original method implementation.
    openSleepMenu: () => {
      const state = this.ui.state;
      const minutes = [5, 15, 30, 45, 60];
      const activeMin = state.sleepTimerEndsAt
        ? Math.round((state.sleepTimerEndsAt - Date.now()) / 60000)
        : null;

      state.modalOpen(`
        <div data-modal="sleep" class="sleep-menu">
          <div class="head"><h2 class="title">Sleep Timer</h2>
            <button onclick="window.closeModal()" class="close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </div>
          <div data-list="options" class="sleep-options">
            ${minutes
              .map(
                (m) =>
                  `<button class="sleep-option ${activeMin === m ? "active" : ""}" data-sleep-min="${m}"><span class="sleep-option-label">${m} minutes</span></button>`
              )
              .join("")}
            <button class="sleep-option ${state.sleepTimerTrackEnd ? "active" : ""}" data-sleep-track="1"><span class="sleep-option-label">End of current track</span></button>
            <button class="sleep-option sleep-option-off" data-sleep-off="1"><span class="sleep-option-label">Off</span></button>
          </div>
        </div>
      `);

      document
        .querySelectorAll("#modal [data-sleep-min]")
        .forEach((btn) =>
          btn.addEventListener("click", () => this.setSleepTimer(parseInt(btn.dataset.sleepMin, 10)))
        );

      document
        .querySelector("#modal [data-sleep-track]")
        ?.addEventListener("click", () => this.setSleepTrackEnd());

      document.querySelector("#modal [data-sleep-off]")?.addEventListener("click", () => {
        this.clearSleepTimer();
        state.modalClose();
      });
    },

    // setSleepTimer — original method implementation.
    setSleepTimer: (minutes) => {
      const state = this.ui.state;
      this.clearSleepTimer({ silent: true });

      state.sleepTimerEndsAt = Date.now() + minutes * 60 * 1000;
      state.sleepTimerId = setTimeout(() => this.fireSleepTimer(), minutes * 60 * 1000);

      document.getElementById("sleep-btn")?.classList.add("active");
      this.startSleepBadge();
      state.modalClose();
      state.showToast(`Sleep timer: ${minutes} min`);
    },

    // setSleepTrackEnd — original method implementation.
    setSleepTrackEnd: () => {
      const state = this.ui.state;
      this.clearSleepTimer({ silent: true });

      state.sleepTimerTrackEnd = true;
      document.getElementById("sleep-btn")?.classList.add("active");
      this.updateSleepBadge();
      state.modalClose();
      state.showToast("Sleep timer: stops after the current track");
    },

    // clearSleepTimer — original method implementation.
    clearSleepTimer: ({ silent = false } = {}) => {
      const state = this.ui.state;

      if (state.sleepTimerId) clearTimeout(state.sleepTimerId);
      state.sleepTimerId = null;
      state.sleepTimerEndsAt = null;
      state.sleepTimerTrackEnd = false;

      if (this.sleepBadgeTimer) {
        clearInterval(this.sleepBadgeTimer);
        this.sleepBadgeTimer = null;
      }

      document.getElementById("sleep-btn")?.classList.remove("active");
      this.updateSleepBadge();

      if (!silent) state.showToast("Sleep timer off");
    },

    // fireSleepTimer — original method implementation.
    fireSleepTimer: () => {
      const state = this.ui.state;
      state.sleepTimerId = null;
      state.sleepTimerEndsAt = null;

      if (state.isPlaying) this.ui.audioPlayer.togglePlay();

      this.clearSleepTimer({ silent: true });
      state.showToast("Sleep timer ended");
    },

    // startSleepBadge — original method implementation.
    startSleepBadge: () => {
      if (this.sleepBadgeTimer) clearInterval(this.sleepBadgeTimer);
      this.updateSleepBadge();
      this.sleepBadgeTimer = setInterval(() => this.updateSleepBadge(), 1000);
    },

    // updateSleepBadge — original method implementation.
    updateSleepBadge: () => {
      const btn = document.getElementById("sleep-btn");
      if (!btn) return;

      const state = this.ui.state;
      let badge = btn.querySelector(".sleep-badge");
      const remaining = state.sleepTimerEndsAt
        ? Math.max(0, state.sleepTimerEndsAt - Date.now())
        : null;

      if (remaining == null && !state.sleepTimerTrackEnd) {
        badge?.remove();
        return;
      }

      if (!badge) {
        badge = document.createElement("span");
        badge.className = "sleep-badge";
        btn.appendChild(badge);
      }

      badge.textContent = state.sleepTimerTrackEnd
        ? "track"
        : Utils.fmtTime(Math.ceil(remaining / 1000));
    },
  };

  // RENDER — operations grouped by responsibility.
  render = {
    // renderMiniPlayer — original method implementation.
    renderMiniPlayer: () => {
      this.bindAudioEvents();

      const container = document.getElementById("player-bar-container");
      const state = this.ui.state;
      const currentSong = state.currentSong;
      const progress =
        currentSong && state.duration ? (state.currentTime / state.duration) * 100 : 0;

      const pauseSVG = Icons.player.pause(22);
      const playSVG = Icons.player.play(22);
      const skipSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 512" width="20" height="20"><path opacity=".4" fill="currentColor" d="M0 72L0 440c0 14.7 8.1 28.2 21 35.2s28.7 6.3 41-1.8l258-169.6 0-95.7-258-169.6c-12.3-8.1-28-8.8-41-1.8S0 57.3 0 72z"/><path fill="currentColor" d="M352 32l0 0c17.7 0 32 14.3 32 32l0 384c0 17.7-14.3 32-32 32l0 0c-17.7 0-32-14.3-32-32l0-384c0-17.7 14.3-32 32-32z"/></svg>`;

      const defaultCover = Config.DEFAULT_COVER;
      const artwork = currentSong ? currentSong.coverUrl || defaultCover : defaultCover;
      const title = currentSong ? currentSong.title : "MyBeats";
      const artistDisplay = currentSong ? this.ui.artistNameTooltip(currentSong.artistId) : "Music";
      const isFav = currentSong ? this.ui.favorites.isSong(currentSong.id) : false;

      container.innerHTML = `
        <div data-player="mini" class="mini-player">
          <div class="mini-player-inner" id="open-drawer">
            <div class="track"><div class="mini-progress" id="mini-progress" style="width: ${progress}%;"></div></div>
            <div class="bar">
              <div class="mini-cover cover"><img src="${artwork}" class="mini-cover-img" onerror="this.style.display='none'"></div>
              <div class="info">
                <p class="title">${title}</p>
                <p class="sub">${artistDisplay}</p>
              </div>
              <div class="actions">
                <button id="fav-mini" class="${isFav ? "favorited" : ""}" ${!currentSong ? "disabled" : ""}>${currentSong ? this.ui.likeStatus("song", isFav, false, null) : '<i class="fa-solid fa-heart not-liked-icon"></i>'}</button>
                <button id="toggle-play-mini" class="toggle" ${!currentSong ? "disabled" : ""}>${currentSong ? (state.isPlaying ? pauseSVG : playSVG) : playSVG}<span class="miniToggleLabel">${state.isPlaying && currentSong ? "Pause" : "Play"}</span></button>
                <button id="skip-forward-mini" ${!currentSong ? "disabled" : ""}>${skipSVG}</button>
              </div>
            </div>
          </div>
        </div>
      `;

      const openDrawerBtn = document.getElementById("open-drawer");
      if (openDrawerBtn) openDrawerBtn.onclick = () => this.ui.openPlayerDrawer();

      if (currentSong) {
        const favBtn = document.getElementById("fav-mini");
        if (favBtn) {
          favBtn.dataset.favSong = currentSong.id;
          window.heartManager?.bindAll(container);
        }

        const toggleBtn = document.getElementById("toggle-play-mini");
        if (toggleBtn) {
          toggleBtn.onclick = (e) => {
            e.stopPropagation();
            this.ui.audioPlayer.togglePlay();
          };
        }

        const skipBtn = document.getElementById("skip-forward-mini");
        if (skipBtn) {
          skipBtn.onclick = (e) => {
            e.stopPropagation();
            this.ui.audioPlayer.skipForward();
          };
        }
      }

      this.applyPlaybackErrorState();
      if (this.coverBufferVisible) this.showCoverBuffer();

      window.appShell?.syncRailPlayer?.();
    },

    // renderFullPlayer — original method implementation.
    renderFullPlayer: () => {
      const oldDrawer = document.getElementById("full-player-drawer");
      const state = this.ui.state;
      const song = state.currentSong;

      if (oldDrawer && song) {
        const oldImg = oldDrawer.querySelector(".album-art");
        if (oldImg) {
          const currentSrc = oldImg.getAttribute("src");
          if (currentSrc === song.coverUrl) {
            this.softUpdateDrawer(oldDrawer);
            this.attachFullPlayerEvents();
            return;
          }
        }
      }

      document.getElementById("full-player-drawer")?.remove();

      const defaultCover = Config.DEFAULT_COVER;
      const title = song ? song.title : "MyBeats";
      const artistDisplay = song ? this.ui.artistNameTooltip(song.artistId) : "Music";
      const artwork = song ? song.coverUrl || defaultCover : defaultCover;
      const progress = song && state.duration ? (state.currentTime / state.duration) * 100 : 0;
      const isPlaying = song ? state.isPlaying : false;
      const isFav = song ? this.ui.favorites.isSong(song.id) : false;
      const disabledAttr = !song ? 'disabled style="opacity:0.5"' : "";
      const pauseSVG = Icons.player.pause(32);
      const playSVG = Icons.player.play(32);

      document.body.insertAdjacentHTML(
        "beforeend",
        `
        <div data-player="full" class="player-drawer open" id="full-player-drawer">
          <div class="dot-pattern"></div>
          <div class="drawerUpper">
            <div class="drawer-header">
              <button class="header-btn" id="close-drawer">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>
              </button>
              <button class="header-btn" id="queue-toggle">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              </button>
            </div>
            <div class="album-art-wrapper" id="album-wrapper"><img src="${artwork}" alt="${title}" class="album-art"></div>
            <div class="meta">
              <h1 class="title">${title}</h1>
              <p class="sub">${artistDisplay}</p>
            </div>
            <canvas id="visualizer"></canvas>
          </div>
          <div class="control-panel">
            <div class="extra-controls">
              <button class="control-btn" id="share-btn" aria-label="Share" ${disabledAttr}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              </button>
              <button class="control-btn" id="video-btn" aria-label="Watch Video" title="Watch Video" ${disabledAttr}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="3"/><polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none"/><path d="M16 10l5-3v10l-5-3"/></svg>
              </button>
              <button class="speed-btn" id="speed-btn" ${disabledAttr}>${state.playbackRate}x</button>
              <button class="control-btn" id="sleep-btn" aria-label="Sleep Timer" ${disabledAttr}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              </button>
            </div>
            <div class="progress-container" id="progress-container">
              <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-fill" style="width: ${progress}%; background: var(--playerAccent);"></div></div>
              <div class="time-display">
                <span id="drawer-current-time">${song ? state.formatTime(state.currentTime) : "0:00"}</span>
                <span id="total-time">${song ? state.formatTime(state.duration) : "0:00"}</span>
              </div>
            </div>
            <div class="controls">
              <button class="control-btn ${state.isShuffled ? "active" : ""}" id="shuffle-btn" ${disabledAttr}>${Icons.player.shuffle(22)}</button>
              <button class="control-btn" id="prev-btn" ${disabledAttr}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 512" width="28" height="28"><path opacity=".4" fill="currentColor" d="M64 208.1l0 95.7 258 169.6c12.3 8.1 28 8.8 41 1.8s21-20.5 21-35.2l0-368c0-14.7-8.1-28.2-21-35.2s-28.7-6.3-41 1.8L64 208.1z"/><path fill="currentColor" d="M32 32l0 0C14.3 32 0 46.3 0 64L0 448c0 17.7 14.3 32 32 32l0 0c17.7 0 32-14.3 32-32L64 64c0-17.7-14.3-32-32-32z"/></svg>
              </button>
              <button class="play-btn ${isPlaying ? "playing" : ""}" id="play-pause-drawer" ${disabledAttr}>${isPlaying ? pauseSVG : playSVG}</button>
              <button class="control-btn" id="next-btn" ${disabledAttr}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 512" width="28" height="28"><path opacity=".4" fill="currentColor" d="M0 72L0 440c0 14.7 8.1 28.2 21 35.2s28.7 6.3 41-1.8l258-169.6 0-95.7-258-169.6c-12.3-8.1-28-8.8-41-1.8S0 57.3 0 72z"/><path fill="currentColor" d="M352 32l0 0c17.7 0 32 14.3 32 32l0 384c0 17.7-14.3 32-32 32l0 0c-17.7 0-32-14.3-32-32l0-384c0-17.7 14.3-32 32-32z"/></svg>
              </button>
              <button class="control-btn ${isFav ? "favorited" : ""}" id="like-btn" data-song-id="${song?.id || ""}" ${disabledAttr}>${song ? this.ui.likeStatus("song", isFav, false, null) : '<i class="fa-solid fa-heart not-liked-icon"></i>'}</button>
            </div>
          </div>
          <div class="queue-modal ${state.isQueueOpen ? "open" : ""}" id="queue-modal">
            <div class="drag-handle"></div>
            <div class="queue-header">
              <h3 class="title">Up Next</h3>
              <div class="queue-header-actions">
                <button class="queue-action-btn" id="queue-save-playlist" title="Save remaining queue as a playlist">Save as Playlist</button>
                <button class="queue-action-btn" id="queue-clear" title="Clear upcoming songs">Clear</button>
                <button class="control-btn" id="close-queue">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
            <div class="queue-list scroll-contain" id="queue-list"></div>
          </div>
          <div class="lyrics-overlay ${state.isLyricsOpen ? "visible" : ""}" id="lyrics-overlay">
            <div class="lyrics-text"><p>Lyrics will appear here</p><p class="hint">Tap anywhere to close</p></div>
          </div>
        </div>
      `
      );

      this.attachFullPlayerEvents();
      this.renderQueueList();

      if (song) this.setupVisualizer();
      else {
        const canvas = document.getElementById("visualizer");
        if (canvas) canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      }
    },

    // softUpdateDrawer — original method implementation.
    softUpdateDrawer: (drawer) => {
      const song = this.ui.state.currentSong;
      if (!song) return;

      const state = this.ui.state;
      const progress = state.duration ? (state.currentTime / state.duration) * 100 : 0;

      const fill = drawer.querySelector("#progress-fill");
      if (fill) fill.style.width = `${progress}%`;

      const curTime = drawer.querySelector("#drawer-current-time");
      const totTime = drawer.querySelector("#total-time");
      if (curTime) curTime.textContent = state.formatTime(state.currentTime);
      if (totTime) totTime.textContent = state.formatTime(state.duration);

      const playBtn = drawer.querySelector("#play-pause-drawer");
      if (playBtn) {
        playBtn.classList.toggle("playing", state.isPlaying);
        playBtn.innerHTML = state.isPlaying ? Icons.player.pause(32) : Icons.player.play(32);
      }

      const shuffleBtn = drawer.querySelector("#shuffle-btn");
      if (shuffleBtn) shuffleBtn.classList.toggle("active", state.isShuffled);

      const likeBtn = drawer.querySelector("#like-btn");
      if (likeBtn) {
        likeBtn.dataset.favSong = song.id;
        window.heartManager?.bindAll(drawer);
      }

      this.applyPlaybackErrorState();

      if (this.ui.state.isVideoOpen) {
        const drawerEl = document.getElementById("full-player-drawer");
        if (drawerEl) {
          drawerEl.querySelector("#album-wrapper")?.classList.add("video-mode");
          this.renderVideoInfo(drawerEl);
          this.ui.videoController?.remount?.(drawerEl);
        }
      }
    },

    // renderVideoInfo — original method implementation.
    renderVideoInfo: (drawer) => {
      const info = this.ui.state.videoInfo;

      let bar = drawer.querySelector(".video-info-bar");
      if (!info || !this.ui.state.isVideoOpen) {
        if (bar) bar.remove();
        return;
      }

      if (!bar) {
        bar = document.createElement("div");
        bar.className = "video-info-bar";
        const wrapper = drawer.querySelector("#album-wrapper");
        if (!wrapper || !wrapper.parentNode) return;
        wrapper.parentNode.insertBefore(bar, wrapper.nextSibling);
      }

      const videoUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(info.videoId)}`;

      bar.innerHTML = `
        <div class="video-info-text">
          <span class="video-info-label">Now Playing Video</span>
          <span class="video-info-title">${Utils.esc(info.title || "")}</span>
          <span class="video-info-channel">${Utils.esc(info.channel || "")}</span>
        </div>
        <div class="video-info-actions">
          <button type="button" class="video-info-btn" data-video-back title="Back to audio">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            <span>Audio</span>
          </button>
          <a class="video-info-btn" href="${videoUrl}" target="_blank"
             rel="noopener noreferrer" title="Open on YouTube">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/>
              <line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
            <span>YouTube</span>
          </a>
        </div>
      `;

      bar.querySelector("[data-video-back]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.ui.videoController?.close();
      });
    },

    // renderQueueList — original method implementation.
    renderQueueList: () => {
      const list = document.getElementById("queue-list");
      if (!list) return;

      const state = this.ui.state;
      list.innerHTML = "";

      if (!state.queue.length) {
        list.innerHTML = '<div class="empty">Queue is empty</div>';
        return;
      }

      state.queue.forEach((song, idx) => {
        const item = document.createElement("div");
        item.className = `queue-item ${idx === state.queueIndex ? "active" : ""}`;
        item.draggable = true;
        item.dataset.queueIdx = idx;

        item.onclick = (e) => {
          if (e.target.closest(".queue-item-remove") || e.target.closest(".queue-drag-handle")) return;
          this.ui.audioPlayer.playSong(song, state.queue, true, "queue");
          this.closeQueue();
        };

        const indicator =
          idx === state.queueIndex
            ? `<div class="now-playing-indicator"><div class="bar-anim"></div><div class="bar-anim"></div><div class="bar-anim"></div></div>`
            : `<span class="num">${idx + 1}</span>`;

        const cover = song.coverUrl || Config.DEFAULT_COVER;

        item.innerHTML = `
          <span class="queue-drag-handle" title="Drag to reorder">${Icons.general.dragHandle(14)}</span>
          <img src="${cover}" class="queue-item-thumb">
          <div class="queue-item-info"><div class="queue-item-title">${song.title}</div><div class="queue-item-artist">${song.artist}</div></div>
          ${indicator}
          <button class="queue-item-remove" title="Remove from queue">${Icons.general.close(12)}</button>
        `;

        item.querySelector(".queue-item-remove").addEventListener("click", (e) => {
          e.stopPropagation();
          this.removeQueueItem(idx);
        });

        item.addEventListener("dragstart", (e) => {
          this.dragQueueIdx = idx;
          item.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
          try {
            e.dataTransfer.setData("text/plain", String(idx));
          } catch (err) {}
        });

        item.addEventListener("dragend", () => {
          item.classList.remove("dragging");
          this.dragQueueIdx = null;
        });

        item.addEventListener("dragover", (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        });

        item.addEventListener("drop", (e) => {
          e.preventDefault();
          let from = this.dragQueueIdx;
          if (from == null) {
            const parsed = parseInt(e.dataTransfer.getData("text/plain"), 10);
            from = Number.isInteger(parsed) ? parsed : null;
          }
          if (from != null && from !== idx) this.moveQueueItem(from, idx);
        });

        list.appendChild(item);
      });
    },
  };

  // SYNC — operations grouped by responsibility.
  sync = {
    // startProgressLoop — original method implementation.
    startProgressLoop: () => {
      if (this.rafId) return;
      const tick = () => {
        this.updateProgressOnly();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    },

    // stopProgressLoop — original method implementation.
    stopProgressLoop: () => {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.updateProgressOnly();
    },

    // setPlayingUI — original method implementation.
    setPlayingUI: (isPlaying) => {
      const label = `<span class="miniToggleLabel">${isPlaying ? "Pause" : "Play"}</span>`;
      const playSVG = Icons.player.play(22);
      const pauseSVG = Icons.player.pause(22);

      const miniBtn = document.getElementById("toggle-play-mini");
      if (miniBtn) miniBtn.innerHTML = (isPlaying ? pauseSVG : playSVG) + label;

      window.appShell?.syncRailPlayer?.();

      const drawerBtn = document.getElementById("play-pause-drawer");
      if (drawerBtn) {
        drawerBtn.classList.toggle("playing", isPlaying);
        drawerBtn.innerHTML = isPlaying ? Icons.player.pause(32) : Icons.player.play(32);
      }
    },

    // updateProgressOnly — original method implementation.
    updateProgressOnly: () => {
      const state = this.ui.state;
      const pct = state.duration ? (state.currentTime / state.duration) * 100 : 0;
      const pctStr = `${pct}%`;
      const cur = state.formatTime(state.currentTime);
      const total = state.formatTime(state.duration);

      const miniProgress = document.getElementById("mini-progress");
      if (miniProgress) miniProgress.style.width = pctStr;

      const progressFill = document.getElementById("progress-fill");
      if (progressFill) progressFill.style.width = pctStr;

      const curEl = document.getElementById("drawer-current-time");
      if (curEl) curEl.textContent = cur;

      const totalEl = document.getElementById("total-time");
      if (totalEl) totalEl.textContent = total;

      window.appShell?.syncRailProgress?.(pctStr, cur, total);
    },

    // showCoverBuffer — original method implementation.
    showCoverBuffer: () => {
      this.coverBufferVisible = true;
      const cover = document.querySelector("#player-bar-container .mini-cover");
      if (!cover) return;
      if (cover.querySelector(".mini-cover-buffer")) return;

      const overlay = document.createElement("div");
      overlay.className = "mini-cover-buffer";
      const circle = document.createElement("div");
      circle.className = "spnr-circle";
      overlay.appendChild(circle);
      cover.appendChild(overlay);
    },

    // hideCoverBuffer — original method implementation.
    hideCoverBuffer: () => {
      this.coverBufferVisible = false;
      document
        .querySelectorAll("#player-bar-container .mini-cover-buffer")
        .forEach((el) => el.remove());
    },

    // applyPlaybackErrorState — original method implementation.
    applyPlaybackErrorState: () => {
      const state = this.ui.state;
      const hasError = !!(state.audioError && state.currentSong && state.audioError === state.currentSong.id);

      if (hasError) this.hideCoverBuffer();

      const miniInner = document.querySelector("#player-bar-container .mini-player-inner");
      if (miniInner) miniInner.classList.toggle("audio-missing", hasError);

      [
        "toggle-play-mini",
        "skip-forward-mini",
        "play-pause-drawer",
        "prev-btn",
        "next-btn",
        "shuffle-btn",
        "like-btn",
      ].forEach((id) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        if (hasError) btn.setAttribute("disabled", "");
        else if (state.currentSong) btn.removeAttribute("disabled");
      });
    },
  };

  // QUEUE — operations grouped by responsibility.
  queue = {
    // moveQueueItem — original method implementation.
    moveQueueItem: (from, to) => {
      const state = this.ui.state;
      if (from < 0 || from >= state.queue.length || to < 0 || to >= state.queue.length) return;

      const [moved] = state.queue.splice(from, 1);
      state.queue.splice(to, 0, moved);

      if (state.queueIndex === from) state.queueIndex = to;
      else if (from < state.queueIndex && to >= state.queueIndex) state.queueIndex--;
      else if (from > state.queueIndex && to <= state.queueIndex) state.queueIndex++;

      this.renderQueueList();
    },

    // removeQueueItem — original method implementation.
    removeQueueItem: (idx) => {
      const state = this.ui.state;
      if (idx < 0 || idx >= state.queue.length) return;

      const wasCurrent = idx === state.queueIndex;
      state.queue.splice(idx, 1);

      if (wasCurrent) state.queueIndex = idx - 1;
      else if (idx < state.queueIndex) state.queueIndex--;

      this.renderQueueList();
      state.showToast("Removed from queue");
    },

    // clearQueue — original method implementation.
    clearQueue: () => {
      const state = this.ui.state;
      const current = state.queue[state.queueIndex] || state.currentSong;
      state.queue = current ? [current] : [];
      state.queueIndex = current ? 0 : -1;
      this.renderQueueList();
      state.showToast("Queue cleared");
    },

    // saveQueueAsPlaylist — original method implementation.
    saveQueueAsPlaylist: () => {
      const state = this.ui.state;
      const remaining = state.queue.slice(Math.max(0, state.queueIndex + 1));

      if (!remaining.length) {
        state.showToast("No upcoming songs to save");
        return;
      }

      state.modalOpen(`
        <div data-modal="save-queue" class="saveQueue">
          <div class="head"><h2 class="title">Save Queue as Playlist</h2>
            <button onclick="window.closeModal()" class="close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
          </div>
          <p class="note">${remaining.length} upcoming song${remaining.length === 1 ? "" : "s"} will be saved.</p>
          <input type="text" id="save-queue-playlist-name" placeholder="Playlist name" class="input">
          <button id="save-queue-playlist-confirm" class="cta">Save Playlist</button>
        </div>
      `);

      document.getElementById("save-queue-playlist-confirm")?.addEventListener("click", () => {
        const name = document.getElementById("save-queue-playlist-name")?.value.trim();
        if (!name) return;

        state.playlists.push({
          id: Utils.newId("pl"),
          name,
          description: "Up Next Queue songlist saved as a playlist to listen later.",
          tags: [],
          songs: remaining.map((s) => Utils.id(s.id)),
        });

        state.persist();
        state.modalClose();
        state.showToast(`Playlist <b>${name}</b> created`);
      });
    },
  };

  // UTILS — operations grouped by responsibility.
  utils = {
    // setupVisualizer — original method implementation.
    setupVisualizer: () => {
      const canvas = document.getElementById("visualizer");
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      let width;
      let height;

      const resize = () => {
        width = canvas.offsetWidth;
        height = canvas.offsetHeight;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize();
      window.addEventListener("resize", resize);

      let analyser;
      let dataArray;
      let audioConnected = false;

      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioCtx.createMediaElementSource(this.ui.audioPlayer.audio);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
        dataArray = new Uint8Array(analyser.frequencyBinCount);
        audioConnected = true;
      } catch {}

      const barCount = 30;
      const barTargets = new Float32Array(barCount);
      const barCurrent = new Float32Array(barCount);

      let accentRGB = { r: 255, g: 107, b: 107 };
      window.addEventListener("themechange", (e) => {
        if (e.detail?.accent) accentRGB = IdUtils.hslToRgb(e.detail.accent);
      });

      let animFrame;

      const draw = () => {
        ctx.clearRect(0, 0, width, height);

        if (this.ui.state.isPlaying) {
          if (audioConnected && analyser && dataArray) {
            analyser.getByteFrequencyData(dataArray);
            const step = dataArray.length / barCount;
            for (let i = 0; i < barCount; i++) {
              let sum = 0;
              const start = Math.floor(i * step);
              const end = Math.floor((i + 1) * step);
              for (let j = start; j < end; j++) sum += dataArray[j];
              barTargets[i] = sum / Math.max(1, end - start) / 255;
            }
          } else {
            const t = performance.now() / 1000;
            for (let i = 0; i < barCount; i++) {
              barTargets[i] =
                Math.sin(t * 2 + i * 0.4) * 0.3 +
                Math.sin(t * 3.5 + i * 0.7) * 0.2 +
                Math.sin(t * 1.2 + i * 0.2) * 0.15 +
                0.35;
            }
          }

          const lerpFactor = 0.12;
          for (let i = 0; i < barCount; i++) {
            barCurrent[i] += (barTargets[i] - barCurrent[i]) * lerpFactor;
          }

          const halfBars = Math.floor(barCount / 2);
          const barWidth = width / barCount;
          const centerX = width / 2;

          for (let i = 0; i < halfBars; i++) {
            const h = barCurrent[i] * height * 0.85;
            if (h < 1) continue;

            const xLeft = centerX - (i + 1) * barWidth;
            const xRight = centerX + i * barWidth;
            const y = height - h;

            const gradient = ctx.createLinearGradient(0, y, 0, height);
            gradient.addColorStop(0, `rgba(${accentRGB.r},${accentRGB.g},${accentRGB.b}, 0)`);
            gradient.addColorStop(0.5, `rgba(${accentRGB.r},${accentRGB.g},${accentRGB.b}, 0.25)`);
            gradient.addColorStop(1, `rgba(${accentRGB.r},${accentRGB.g},${accentRGB.b}, 0.55)`);
            ctx.fillStyle = gradient;

            const w = barWidth - 2;
            ctx.beginPath();

            if (typeof ctx.roundRect === "function") {
              ctx.roundRect(xLeft, y, w, h, [3, 3, 0, 0]);
              ctx.roundRect(xRight, y, w, h, [3, 3, 0, 0]);
            } else {
              ctx.moveTo(xLeft + 3, y);
              ctx.lineTo(xLeft + w - 3, y);
              ctx.quadraticCurveTo(xLeft + w, y, xLeft + w, y + 3);
              ctx.lineTo(xLeft + w, y + h);
              ctx.lineTo(xLeft, y + h);
              ctx.lineTo(xLeft, y + 3);
              ctx.quadraticCurveTo(xLeft, y, xLeft + 3, y);

              ctx.moveTo(xRight + 3, y);
              ctx.lineTo(xRight + w - 3, y);
              ctx.quadraticCurveTo(xRight + w, y, xRight + w, y + 3);
              ctx.lineTo(xRight + w, y + h);
              ctx.lineTo(xRight, y + h);
              ctx.lineTo(xRight, y + 3);
              ctx.quadraticCurveTo(xRight, y, xRight + 3, y);
            }

            ctx.fill();
          }
        }

        animFrame = requestAnimationFrame(draw);
      };

      draw();

      const observer = new MutationObserver(() => {
        if (!document.getElementById("full-player-drawer")) {
          cancelAnimationFrame(animFrame);
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    },
  };

  // Legacy APIs remain callable until existing consumers are migrated.
  bindAudioEvents(...args) {
    return this.events.bindAudioEvents(...args);
  }
  attachFullPlayerEvents(...args) {
    return this.events.attachFullPlayerEvents(...args);
  }
  attachVideoControls(...args) {
    return this.events.attachVideoControls(...args);
  }
  openDrawer(...args) {
    return this.controls.openDrawer(...args);
  }
  closeDrawer(...args) {
    return this.controls.closeDrawer(...args);
  }
  toggleQueue(...args) {
    return this.controls.toggleQueue(...args);
  }
  openQueue(...args) {
    return this.controls.openQueue(...args);
  }
  closeQueue(...args) {
    return this.controls.closeQueue(...args);
  }
  toggleLyrics(...args) {
    return this.controls.toggleLyrics(...args);
  }
  toggleShare(...args) {
    return this.controls.toggleShare(...args);
  }
  cycleSpeed(...args) {
    return this.controls.cycleSpeed(...args);
  }
  toggleSleepTimer(...args) {
    return this.controls.toggleSleepTimer(...args);
  }
  openSleepMenu(...args) {
    return this.controls.openSleepMenu(...args);
  }
  setSleepTimer(...args) {
    return this.controls.setSleepTimer(...args);
  }
  setSleepTrackEnd(...args) {
    return this.controls.setSleepTrackEnd(...args);
  }
  clearSleepTimer(...args) {
    return this.controls.clearSleepTimer(...args);
  }
  fireSleepTimer(...args) {
    return this.controls.fireSleepTimer(...args);
  }
  startSleepBadge(...args) {
    return this.controls.startSleepBadge(...args);
  }
  updateSleepBadge(...args) {
    return this.controls.updateSleepBadge(...args);
  }
  renderMiniPlayer(...args) {
    return this.render.renderMiniPlayer(...args);
  }
  renderFullPlayer(...args) {
    return this.render.renderFullPlayer(...args);
  }
  softUpdateDrawer(...args) {
    return this.render.softUpdateDrawer(...args);
  }
  renderVideoInfo(...args) {
    return this.render.renderVideoInfo(...args);
  }
  renderQueueList(...args) {
    return this.render.renderQueueList(...args);
  }
  startProgressLoop(...args) {
    return this.sync.startProgressLoop(...args);
  }
  stopProgressLoop(...args) {
    return this.sync.stopProgressLoop(...args);
  }
  setPlayingUI(...args) {
    return this.sync.setPlayingUI(...args);
  }
  updateProgressOnly(...args) {
    return this.sync.updateProgressOnly(...args);
  }
  showCoverBuffer(...args) {
    return this.sync.showCoverBuffer(...args);
  }
  hideCoverBuffer(...args) {
    return this.sync.hideCoverBuffer(...args);
  }
  applyPlaybackErrorState(...args) {
    return this.sync.applyPlaybackErrorState(...args);
  }
  moveQueueItem(...args) {
    return this.queue.moveQueueItem(...args);
  }
  removeQueueItem(...args) {
    return this.queue.removeQueueItem(...args);
  }
  clearQueue(...args) {
    return this.queue.clearQueue(...args);
  }
  saveQueueAsPlaylist(...args) {
    return this.queue.saveQueueAsPlaylist(...args);
  }
  setupVisualizer(...args) {
    return this.utils.setupVisualizer(...args);
  }
}

window.AUDIO_CDN_BASE = AUDIO_CDN_BASE;
window.PlayerState = PlayerState;
window.AudioEngine = AudioEngine;
window.MediaSessionManager = MediaSessionManager;
window.PlayerManager = PlayerManager;