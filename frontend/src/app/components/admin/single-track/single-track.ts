import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Track } from '../../../models';
import { ContentService } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';
import { firstValueFrom } from 'rxjs';

type ArtistOption = {
  artistId: string;
  name: string;
};

type AlbumOption = {
  albumId: string;
  title: string;
};

@Component({
  selector: 'app-single-track',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './single-track.html',
  styleUrl: './single-track.css',
})
export class SingleTrack implements OnInit, OnDestroy {
  track: Track = {
    trackId: '',
    title: '',
    artistIds: [],
    genreIds: [],
    contentId: '',
  };

  loading = true;
  streamUrl = '';
  loadingStream = false;
  streamError = '';
  loadingRatings = false;
  savingRating = false;
  loadingLyrics = false;

  artistNames: string[] = [];
  private artistNameById: Record<string, string> = {};

  artists: ArtistOption[] = [];
  albums: AlbumOption[] = [];
  availableGenres: string[] = [];

  isAdmin = false;
  isEditing = false;
  saving = false;
  customGenreInput = '';
  selectedImageFile: File | null = null;
  imagePreview: string | null = null;
  lyricsStatus: string = 'NOT_STARTED';
  lyricsText = '';
  lyricsAttempts = 0;
  lyricsLastError = '';

  ratingSummary = {
    dislikeCount: 0,
    likeCount: 0,
    loveCount: 0,
    total: 0,
    weightedScore: 0,
  };
  userRatingId: number | null = null;

  private lyricsPollTimeoutId: number | null = null;
  private viewRefreshTimerId: number | null = null;
  private destroyed = false;

  editForm = {
    title: '',
    selectedArtistIds: [] as string[],
    selectedGenreIds: [] as string[],
    albumId: '',
    imageUrl: '',
  };

  constructor(
    private route: ActivatedRoute,
    private contentService: ContentService,
    private artistService: ArtistService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    private router: Router,
  ) {}

  ngOnInit() {
    this.detectAdminRole();
    this.loadArtists();
    this.loadAlbums();
    this.loadGenres();

    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.loading = false;
      return;
    }

    this.contentService.getContentById(id).subscribe({
      next: (res) => {
        this.runInUi(() => {
          const item = res.item;
          this.track = {
            trackId: item.trackId,
            title: item.title,
            artistIds: item.artistIds ?? [],
            genreIds: item.genreIds ?? [],
            imageUrl: item.imageUrl,
            contentId: item.contentId,
            albumId: item.albumId,
          };

          this.syncArtistNames();
          this.seedEditForm();
          this.mergeGenresFromTrack();

          this.loading = false;
          this.loadStream();
          this.loadRatings();
          this.loadLyrics();
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('getContentById error:', err);
          this.loading = false;
        });
      },
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopLyricsPolling();
    if (this.viewRefreshTimerId !== null) {
      window.clearTimeout(this.viewRefreshTimerId);
      this.viewRefreshTimerId = null;
    }
  }

  onEdit() {
    this.seedEditForm();
    this.selectedImageFile = null;
    this.imagePreview = null;
    this.isEditing = true;
  }

  cancelEdit() {
    this.isEditing = false;
    this.customGenreInput = '';
    this.selectedImageFile = null;
    this.imagePreview = null;
  }

  async saveEdit() {
    if (!this.track.trackId) return;

    const title = this.editForm.title.trim();
    const artistIds = [...new Set(this.editForm.selectedArtistIds.map((id) => id.trim()).filter(Boolean))];
    const genreIds = [...new Set(this.editForm.selectedGenreIds.map((genre) => genre.trim()).filter(Boolean))];

    if (!title) {
      alert('Title is required.');
      return;
    }

    if (artistIds.length === 0) {
      alert('Select at least one artist.');
      return;
    }

    this.runInUi(() => {
      this.saving = true;
    });
    try {
      let finalImageUrl = this.editForm.imageUrl.trim() || undefined;

      if (this.selectedImageFile) {
        const ext = this.selectedImageFile.name.split('.').pop() || 'jpg';
        const type = this.selectedImageFile.type || 'image/jpeg';
        const folder = 'images/tracks';

        const presign = await firstValueFrom(this.contentService.getPresignedUrl(ext, type, folder));
        const uploadResponse = await fetch(presign.uploadUrl, {
          method: 'PUT',
          body: this.selectedImageFile,
          headers: {
            'Content-Type': type,
          },
        });

        if (!uploadResponse.ok) {
          throw new Error('S3 track image upload failed');
        }
        finalImageUrl = presign.uploadUrl.split('?')[0];
      }

      await firstValueFrom(
        this.contentService.updateTrack(this.track.trackId, {
          title,
          artistIds,
          genreIds,
          albumId: this.editForm.albumId.trim() || undefined,
          imageUrl: finalImageUrl,
        })
      );

      this.runInUi(() => {
        this.track = {
          ...this.track,
          title,
          artistIds,
          genreIds,
          albumId: this.editForm.albumId.trim() || undefined,
          imageUrl: finalImageUrl,
        };
        this.syncArtistNames();
        this.mergeGenresFromTrack();
        this.isEditing = false;
        this.selectedImageFile = null;
        this.imagePreview = null;
      });
    } catch (err) {
      console.error('Update track failed', err);
      this.runInUi(() => {
        alert('Failed to update track');
      });
    } finally {
      this.runInUi(() => {
        this.saving = false;
      });
    }
  }

  onEditImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.selectedImageFile = file;

    if (!file) {
      this.imagePreview = null;
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      this.imagePreview = reader.result as string;
      this.scheduleViewRefresh();
    };
    reader.readAsDataURL(file);
  }

  removeEditImage() {
    this.selectedImageFile = null;
    this.imagePreview = null;
  }

  onDelete() {
    if (!this.track?.trackId) return;
    if (!confirm('Delete this track?')) return;

    this.contentService.deleteTrack(this.track.trackId).subscribe({
      next: () => {
        alert('Track deleted');
        this.router.navigate(['/admin-home-dashboard']);
      },
      error: (err) => {
        console.error('Delete failed', err);
        alert('Failed to delete track');
      },
    });
  }

  loadStream() {
    const id = this.getPrimaryContentId();
    if (!id) return;
    this.loadingStream = true;
    this.streamError = '';

    this.contentService.getStreamUrl(id).subscribe({
      next: (res) => {
        this.runInUi(() => {
          this.streamUrl = res.streamUrl;
          this.loadingStream = false;
          this.streamError = '';
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('Failed to load stream URL', err);
          this.loadingStream = false;
          this.streamError = 'Audio stream trenutno nije dostupan.';
        });
      },
    });
  }

  loadRatings() {
    const id = this.getPrimaryContentId();
    if (!id) return;
    this.loadingRatings = true;

    this.contentService.getRatings(id).subscribe({
      next: (res) => {
        this.runInUi(() => {
          this.ratingSummary = {
            dislikeCount: Number(res.summary?.dislikeCount ?? 0),
            likeCount: Number(res.summary?.likeCount ?? 0),
            loveCount: Number(res.summary?.loveCount ?? 0),
            total: Number(res.summary?.total ?? 0),
            weightedScore: Number(res.summary?.weightedScore ?? 0),
          };
          this.userRatingId =
            typeof res.userRatingId === 'number' ? res.userRatingId : null;
          this.loadingRatings = false;
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('Failed to load ratings', err);
          this.loadingRatings = false;
        });
      },
    });
  }

  setRating(ratingId: 1 | 2 | 3) {
    const id = this.getPrimaryContentId();
    if (!id || this.savingRating) return;

    this.savingRating = true;
    this.contentService.setRating(id, ratingId).subscribe({
      next: () => {
        this.runInUi(() => {
          this.savingRating = false;
          this.loadRatings();
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('Failed to set rating', err);
          this.savingRating = false;
          alert('Failed to save rating');
        });
      },
    });
  }

  clearRating() {
    const id = this.getPrimaryContentId();
    if (!id || this.savingRating) return;

    this.savingRating = true;
    this.contentService.clearRating(id).subscribe({
      next: () => {
        this.runInUi(() => {
          this.savingRating = false;
          this.loadRatings();
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('Failed to clear rating', err);
          this.savingRating = false;
          alert('Failed to clear rating');
        });
      },
    });
  }

  loadLyrics() {
    const id = this.getPrimaryContentId();
    if (!id) return;
    this.loadingLyrics = true;

    this.contentService.getLyrics(id).subscribe({
      next: (res) => {
        this.runInUi(() => {
          this.lyricsStatus = String(res.status ?? 'NOT_STARTED');
          this.lyricsText = String(res.transcriptText ?? '');
          this.lyricsAttempts = Number(res.attempts ?? 0);
          this.lyricsLastError = String(res.lastError ?? '');
          this.loadingLyrics = false;

          if (this.lyricsStatus === 'PENDING' || this.lyricsStatus === 'IN_PROGRESS') {
            this.scheduleLyricsPolling();
          } else {
            this.stopLyricsPolling();
          }
        });
      },
      error: (err) => {
        this.runInUi(() => {
          console.error('Failed to load lyrics', err);
          this.loadingLyrics = false;
          this.scheduleLyricsPolling();
        });
      },
    });
  }

  getLyricsFailureMessage(): string {
    const raw = this.lyricsLastError?.trim();
    if (!raw) {
      return 'Lyrics processing failed due to a transcription service error.';
    }

    if (raw.includes('needs a subscription for the service')) {
      return 'Amazon Transcribe nije aktiviran za ovaj AWS nalog/region.';
    }

    return raw;
  }

  getLyricsStatusLabel(): string {
    if (this.lyricsStatus === 'COMPLETED') return 'Lyrics ready';
    if (this.lyricsStatus === 'FAILED') return 'Lyrics failed';
    if (this.lyricsStatus === 'IN_PROGRESS') return 'Transcribing...';
    if (this.lyricsStatus === 'PENDING') return 'Queued for transcription...';
    return 'Lyrics not available yet';
  }

  private scheduleLyricsPolling() {
    this.stopLyricsPolling();
    this.lyricsPollTimeoutId = window.setTimeout(() => this.loadLyrics(), 8000);
  }

  private stopLyricsPolling() {
    if (this.lyricsPollTimeoutId !== null) {
      window.clearTimeout(this.lyricsPollTimeoutId);
      this.lyricsPollTimeoutId = null;
    }
  }

  onEditArtistToggle(artistId: string, checked: boolean) {
    if (checked) {
      if (!this.editForm.selectedArtistIds.includes(artistId)) {
        this.editForm.selectedArtistIds = [...this.editForm.selectedArtistIds, artistId];
      }
      return;
    }

    this.editForm.selectedArtistIds = this.editForm.selectedArtistIds.filter((id) => id !== artistId);
  }

  onEditGenreToggle(genre: string, checked: boolean) {
    if (checked) {
      if (!this.editForm.selectedGenreIds.includes(genre)) {
        this.editForm.selectedGenreIds = [...this.editForm.selectedGenreIds, genre];
      }
      return;
    }

    this.editForm.selectedGenreIds = this.editForm.selectedGenreIds.filter((item) => item !== genre);
  }

  isEditArtistSelected(artistId: string): boolean {
    return this.editForm.selectedArtistIds.includes(artistId);
  }

  isEditGenreSelected(genre: string): boolean {
    return this.editForm.selectedGenreIds.includes(genre);
  }

  addCustomGenre() {
    const genre = this.customGenreInput.trim();
    if (!genre) return;

    if (!this.availableGenres.includes(genre)) {
      this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
    }

    if (!this.editForm.selectedGenreIds.includes(genre)) {
      this.editForm.selectedGenreIds = [...this.editForm.selectedGenreIds, genre];
    }

    this.customGenreInput = '';
  }

  private seedEditForm() {
    this.editForm = {
      title: this.track.title ?? '',
      selectedArtistIds: [...(this.track.artistIds ?? [])],
      selectedGenreIds: [...(this.track.genreIds ?? [])],
      albumId: this.track.albumId ?? '',
      imageUrl: this.track.imageUrl ?? '',
    };
  }

  private mergeGenresFromTrack() {
    const merged = new Set<string>([...this.availableGenres, ...(this.track.genreIds ?? [])]);
    this.availableGenres = Array.from(merged).sort((a, b) => a.localeCompare(b));
  }

  private loadArtists() {
    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        this.runInUi(() => {
          const items = Array.isArray(res?.items) ? res.items : [];
          this.artistNameById = {};
          this.artists = items
            .map((artist: any) => ({
              artistId: String(artist.artistId ?? '').trim(),
              name: String(artist.name ?? 'Unknown artist'),
            }))
            .filter((artist: ArtistOption) => !!artist.artistId);

          for (const artist of this.artists) {
            this.artistNameById[artist.artistId] = artist.name;
          }

          this.syncArtistNames();
        });
      },
      error: (err) => console.error('Failed to load artists', err),
    });
  }

  private loadAlbums() {
    this.contentService.getAlbums().subscribe({
      next: (res) => {
        this.runInUi(() => {
          const items = Array.isArray(res?.items) ? res.items : [];
          this.albums = items
            .map((album) => ({
              albumId: String(album.albumId ?? '').trim(),
              title: String(album.title ?? 'Untitled album'),
            }))
            .filter((album) => !!album.albumId);
        });
      },
      error: (err) => {
        console.error('Failed to load albums', err);
      },
    });
  }

  private loadGenres() {
    this.contentService.getDiscoverGenres().subscribe({
      next: (res) => {
        this.runInUi(() => {
          const genres = Array.isArray(res?.genres)
            ? res.genres.map((genre) => String(genre).trim()).filter(Boolean)
            : [];
          this.availableGenres = Array.from(new Set(genres)).sort((a, b) => a.localeCompare(b));
          this.mergeGenresFromTrack();
        });
      },
      error: (err) => {
        console.error('Failed to load genres', err);
      },
    });
  }

  private syncArtistNames() {
    this.artistNames = (this.track.artistIds ?? []).map((id) => this.artistNameById[id] ?? id);
  }

  private detectAdminRole() {
    this.contentService.getIdTokenClaims().subscribe((claims: any) => {
      this.runInUi(() => {
        const raw = claims?.['cognito:groups'];
        const groups = Array.isArray(raw)
          ? raw
          : typeof raw === 'string'
            ? raw.split(',').map((x: string) => x.trim())
            : [];
        this.isAdmin = groups.includes('Admin');
      });
    });
  }

  private getPrimaryContentId(): string {
    return (this.track.contentId || this.track.trackId || '').trim();
  }

  private runInUi(fn: () => void) {
    if (NgZone.isInAngularZone()) {
      fn();
    } else {
      this.ngZone.run(fn);
    }
    this.scheduleViewRefresh();
  }

  private scheduleViewRefresh() {
    if (this.destroyed) return;
    if (this.viewRefreshTimerId !== null) {
      return;
    }

    this.viewRefreshTimerId = window.setTimeout(() => {
      this.viewRefreshTimerId = null;
      if (this.destroyed) return;
      try {
        this.cdr.detectChanges();
      } catch {
        // no-op
      }
    }, 0);
  }
}
