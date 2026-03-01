import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Track } from '../../../models';
import { ContentService } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';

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
export class SingleTrack implements OnInit {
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

  artistNames: string[] = [];
  private artistNameById: Record<string, string> = {};

  artists: ArtistOption[] = [];
  albums: AlbumOption[] = [];
  availableGenres: string[] = [];

  isAdmin = false;
  isEditing = false;
  saving = false;
  customGenreInput = '';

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
        this.cdr.detectChanges();
        this.loadStream();
      },
      error: (err) => {
        console.error('getContentById error:', err);
        this.loading = false;
      },
    });
  }

  onEdit() {
    this.seedEditForm();
    this.isEditing = true;
  }

  cancelEdit() {
    this.isEditing = false;
    this.customGenreInput = '';
  }

  saveEdit() {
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

    this.saving = true;
    this.contentService
      .updateTrack(this.track.trackId, {
        title,
        artistIds,
        genreIds,
        albumId: this.editForm.albumId.trim() || undefined,
        imageUrl: this.editForm.imageUrl.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.track = {
            ...this.track,
            title,
            artistIds,
            genreIds,
            albumId: this.editForm.albumId.trim() || undefined,
            imageUrl: this.editForm.imageUrl.trim() || undefined,
          };
          this.syncArtistNames();
          this.mergeGenresFromTrack();
          this.isEditing = false;
          this.saving = false;
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Update track failed', err);
          this.saving = false;
          alert('Failed to update track');
        },
      });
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
    if (!this.track?.contentId) return;
    this.loadingStream = true;

    this.contentService.getStreamUrl(this.track.contentId).subscribe({
      next: (res) => {
        this.streamUrl = res.streamUrl;
        this.loadingStream = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load stream URL', err);
        this.loadingStream = false;
        this.cdr.detectChanges();
      },
    });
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
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Failed to load artists', err),
    });
  }

  private loadAlbums() {
    this.contentService.getAlbums().subscribe({
      next: (res) => {
        const items = Array.isArray(res?.items) ? res.items : [];
        this.albums = items
          .map((album) => ({
            albumId: String(album.albumId ?? '').trim(),
            title: String(album.title ?? 'Untitled album'),
          }))
          .filter((album) => !!album.albumId);
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load albums', err);
      },
    });
  }

  private loadGenres() {
    this.contentService.getDiscoverGenres().subscribe({
      next: (res) => {
        const genres = Array.isArray(res?.genres)
          ? res.genres.map((genre) => String(genre).trim()).filter(Boolean)
          : [];
        this.availableGenres = Array.from(new Set(genres)).sort((a, b) => a.localeCompare(b));
        this.mergeGenresFromTrack();
        this.cdr.detectChanges();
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
      const raw = claims?.['cognito:groups'];
      const groups = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
          ? raw.split(',').map((x: string) => x.trim())
          : [];
      this.isAdmin = groups.includes('Admin');
    });
  }
}
