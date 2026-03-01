import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Album, Track } from '../../../models';
import { ContentService, TrackDto } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';
import { firstValueFrom } from 'rxjs';

type ArtistOption = {
  artistId: string;
  name: string;
};

@Component({
  selector: 'app-single-album',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './single-album.html',
  styleUrl: './single-album.css',
})
export class SingleAlbum implements OnInit {
  loading = true;
  isAdmin = false;

  album: Album = {
    albumId: '',
    title: '',
    artistIds: [],
    releaseDate: '',
    genreIds: [],
    createdAt: '',
  };

  albumTracks: Track[] = [];
  private artistNameById: Record<string, string> = {};
  artists: ArtistOption[] = [];
  availableGenres: string[] = [];

  isEditing = false;
  saving = false;
  selectedFile: File | null = null;
  imagePreview: string | null = null;
  customGenreInput = '';

  editForm = {
    title: '',
    selectedArtistIds: [] as string[],
    selectedGenreIds: [] as string[],
    releaseDate: '',
    imageUrl: '',
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private contentService: ContentService,
    private artistService: ArtistService,
  ) {}

  ngOnInit() {
    this.detectAdminRole();
    this.loadArtists();
    this.loadGenres();

    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (!id) {
        this.loading = false;
        return;
      }
      this.loadAlbum(id);
    });
  }

  private loadAlbum(id: string) {
    this.loading = true;

    this.contentService.getAlbumById(id).subscribe({
      next: (res) => {
        const item = res.item;

        this.album = {
          albumId: item.albumId,
          title: item.title,
          artistIds: Array.isArray(item.artistIds) ? item.artistIds : [],
          releaseDate: item.releaseDate ?? '',
          genreIds: Array.isArray(item.genreIds) ? item.genreIds : [],
          imageUrl: item.imageUrl,
          createdAt: item.createdAt ?? '',
        };

        this.seedEditForm();
        this.mergeGenresFromAlbum();

        this.contentService.getTracksByAlbum(id).subscribe({
          next: (tracks) => {
            this.albumTracks = tracks.map((track) => this.mapTrackDto(track));
            this.loading = false;
            this.cdr.detectChanges();
          },
          error: (err) => {
            console.error('Failed to load album tracks', err);
            this.albumTracks = [];
            this.loading = false;
            this.cdr.detectChanges();
          },
        });
      },
      error: (err) => {
        console.error('Failed to load album', err);
        alert('Album not found.');
        this.loading = false;
        this.router.navigate(['/admin-home-dashboard']);
      },
    });
  }

  private mapTrackDto(track: TrackDto): Track {
    return {
      trackId: track.trackId,
      contentId: track.contentId,
      title: track.title,
      artistIds: Array.isArray(track.artistIds) ? track.artistIds : [],
      genreIds: Array.isArray(track.genreIds) ? track.genreIds : [],
      albumId: track.albumId,
      imageUrl: track.imageUrl,
    };
  }

  onEdit() {
    this.seedEditForm();
    this.isEditing = true;
  }

  cancelEdit() {
    this.isEditing = false;
    this.selectedFile = null;
    this.imagePreview = null;
    this.customGenreInput = '';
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

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.selectedFile = file;
    const reader = new FileReader();
    reader.onload = () => {
      this.imagePreview = reader.result as string;
      this.cdr.detectChanges();
    };
    reader.readAsDataURL(file);
  }

  async saveEdit() {
    if (!this.album.albumId) return;

    const title = this.editForm.title.trim();
    const artistIds = [...new Set(this.editForm.selectedArtistIds.map((id) => id.trim()).filter(Boolean))];
    const genreIds = [...new Set(this.editForm.selectedGenreIds.map((genre) => genre.trim()).filter(Boolean))];

    if (!title || artistIds.length === 0) {
      alert('Album title and at least one artist are required.');
      return;
    }

    this.saving = true;

    try {
      let finalImageUrl = this.editForm.imageUrl.trim();

      if (this.selectedFile) {
        const ext = this.selectedFile.name.split('.').pop() || 'jpg';
        const type = this.selectedFile.type || 'image/jpeg';
        const folder = 'images/albums';

        const presign = await firstValueFrom(this.contentService.getPresignedUrl(ext, type, folder));

        const uploadResponse = await fetch(presign.uploadUrl, {
          method: 'PUT',
          body: this.selectedFile,
          headers: {
            'Content-Type': type,
          },
        });

        if (!uploadResponse.ok) {
          throw new Error('S3 upload failed');
        }

        finalImageUrl = presign.uploadUrl.split('?')[0];
      }

      await firstValueFrom(
        this.contentService.updateAlbum(this.album.albumId, {
          title,
          artistIds,
          genreIds,
          releaseDate: this.editForm.releaseDate || undefined,
          imageUrl: finalImageUrl || undefined,
        })
      );

      this.album = {
        ...this.album,
        title,
        artistIds,
        genreIds,
        releaseDate: this.editForm.releaseDate,
        imageUrl: finalImageUrl || undefined,
      };

      this.isEditing = false;
      this.selectedFile = null;
      this.imagePreview = null;
      this.customGenreInput = '';
      this.saving = false;
      this.cdr.detectChanges();
    } catch (err) {
      console.error('Update album failed', err);
      this.saving = false;
      alert('Failed to update album.');
    }
  }

  onDelete() {
    if (!this.album.albumId) return;
    if (!confirm('Are you sure you want to delete this album?')) return;

    this.contentService.deleteAlbum(this.album.albumId).subscribe({
      next: () => {
        alert('Album deleted.');
        this.router.navigate(['/admin-home-dashboard']);
      },
      error: (err) => {
        console.error('Delete album failed', err);
        alert('Failed to delete album.');
      },
    });
  }

  getArtistNames(artistIds: string[]) {
    if (!artistIds?.length) return 'Unknown artist';
    return artistIds.map((id) => this.artistNameById[id] ?? id).join(', ');
  }

  private seedEditForm() {
    this.editForm = {
      title: this.album.title,
      selectedArtistIds: [...(this.album.artistIds ?? [])],
      selectedGenreIds: [...(this.album.genreIds ?? [])],
      releaseDate: this.album.releaseDate,
      imageUrl: this.album.imageUrl ?? '',
    };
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
          .filter((artist: ArtistOption) => !!artist.artistId)
          .sort((a: ArtistOption, b: ArtistOption) => a.name.localeCompare(b.name));

        for (const artist of this.artists) {
          this.artistNameById[artist.artistId] = artist.name;
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load artists map', err);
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
        this.mergeGenresFromAlbum();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load genres', err);
      },
    });
  }

  private mergeGenresFromAlbum() {
    const merged = new Set<string>([...this.availableGenres, ...(this.album.genreIds ?? [])]);
    this.availableGenres = Array.from(merged).sort((a, b) => a.localeCompare(b));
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
