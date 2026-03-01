import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ArtistService } from '../../../services/artists.service';
import { ContentService } from '../../../services/content.service';

type ArtistOption = {
  artistId: string;
  name: string;
};

type AlbumOption = {
  albumId: string;
  title: string;
};

@Component({
  selector: 'app-upload-track',
  imports: [CommonModule, FormsModule, RouterLink],
  standalone: true,
  templateUrl: './upload-track.html',
  styleUrl: './upload-track.css',
})
export class UploadTrack implements OnInit {
  selectedFile?: File;
  selectedImageFile?: File;
  imagePreview: string | null = null;

  title = '';
  selectedAlbumId = '';

  artists: ArtistOption[] = [];
  albums: AlbumOption[] = [];
  availableGenres: string[] = [];

  selectedArtistIds: string[] = [];
  selectedGenreIds: string[] = [];
  customGenreInput = '';

  uploading = false;
  loadingArtists = false;
  loadingAlbums = false;
  loadingGenres = false;

  artistsLoadError = '';
  albumsLoadError = '';
  genresLoadError = '';

  constructor(
    private contentService: ContentService,
    private artistService: ArtistService,
  ) {}

  ngOnInit(): void {
    this.loadOptions();
  }

  retryArtists() {
    this.loadArtists(0);
  }

  retryAlbums() {
    this.loadAlbums(0);
  }

  retryGenres() {
    this.loadGenres(0);
  }

  onArtistCheckboxChange(artistId: string, checked: boolean) {
    if (checked) {
      if (!this.selectedArtistIds.includes(artistId)) {
        this.selectedArtistIds = [...this.selectedArtistIds, artistId];
      }
      return;
    }

    this.selectedArtistIds = this.selectedArtistIds.filter((id) => id !== artistId);
  }

  onGenreCheckboxChange(genre: string, checked: boolean) {
    if (checked) {
      if (!this.selectedGenreIds.includes(genre)) {
        this.selectedGenreIds = [...this.selectedGenreIds, genre];
      }
      return;
    }

    this.selectedGenreIds = this.selectedGenreIds.filter((item) => item !== genre);
  }

  isArtistSelected(artistId: string): boolean {
    return this.selectedArtistIds.includes(artistId);
  }

  isGenreSelected(genre: string): boolean {
    return this.selectedGenreIds.includes(genre);
  }

  addCustomGenre() {
    const genre = this.customGenreInput.trim();
    if (!genre) return;

    if (!this.availableGenres.includes(genre)) {
      this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
    }

    if (!this.selectedGenreIds.includes(genre)) {
      this.selectedGenreIds = [...this.selectedGenreIds, genre];
    }

    this.customGenreInput = '';
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFile = input.files[0];
    }
  }

  onImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      this.selectedImageFile = undefined;
      this.imagePreview = null;
      return;
    }

    this.selectedImageFile = file;
    const reader = new FileReader();
    reader.onload = () => {
      this.imagePreview = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  async upload() {
    if (!this.selectedFile || !this.title.trim() || this.selectedArtistIds.length === 0) {
      alert('Missing required fields: file, title, and at least one artist');
      return;
    }

    const genreIds = [...new Set(this.selectedGenreIds.map((genre) => genre.trim()).filter(Boolean))];

    try {
      this.uploading = true;

      const extension = this.selectedFile.name.split('.').pop() || 'mp3';
      const contentType = this.selectedFile.type || 'audio/mpeg';
      const folder = 'tracks';

      const presign = await firstValueFrom(this.contentService.getPresignedUrl(extension, contentType, folder));
      const uploadResponse = await fetch(presign.uploadUrl, {
        method: 'PUT',
        body: this.selectedFile,
        headers: {
          'Content-Type': contentType,
        },
      });

      if (!uploadResponse.ok) {
        throw new Error('S3 upload failed');
      }

      let finalImageUrl: string | undefined = undefined;
      if (this.selectedImageFile) {
        const imageExtension = this.selectedImageFile.name.split('.').pop() || 'jpg';
        const imageType = this.selectedImageFile.type || 'image/jpeg';
        const imageFolder = 'images/tracks';

        const imagePresign = await firstValueFrom(
          this.contentService.getPresignedUrl(imageExtension, imageType, imageFolder)
        );
        const imageUploadResponse = await fetch(imagePresign.uploadUrl, {
          method: 'PUT',
          body: this.selectedImageFile,
          headers: {
            'Content-Type': imageType,
          },
        });

        if (!imageUploadResponse.ok) {
          throw new Error('S3 image upload failed');
        }

        finalImageUrl = imagePresign.uploadUrl.split('?')[0];
      }

      await firstValueFrom(
        this.contentService.completeUpload({
          title: this.title.trim(),
          s3Key: presign.s3Key,
          artistIds: this.selectedArtistIds,
          genreIds,
          albumId: this.selectedAlbumId || undefined,
          imageUrl: finalImageUrl,
          filename: this.selectedFile.name,
          fileType: contentType,
          fileSize: this.selectedFile.size,
          fileCreatedAt: undefined,
          fileLastModified: new Date(this.selectedFile.lastModified).toISOString(),
        })
      );

      alert('Upload successful');

      this.title = '';
      this.selectedAlbumId = '';
      this.selectedArtistIds = [];
      this.selectedGenreIds = [];
      this.customGenreInput = '';
      this.selectedFile = undefined;
      this.selectedImageFile = undefined;
      this.imagePreview = null;
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    } finally {
      this.uploading = false;
    }
  }

  private loadOptions() {
    this.loadArtists(0);
    this.loadAlbums(0);
    this.loadGenres(0);
  }

  private loadArtists(retryCount: number) {
    this.loadingArtists = true;
    this.artistsLoadError = '';

    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        const raw = Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res)
            ? res
            : [];

        this.artists = raw
          .map((artist: any) => ({
            artistId: String(artist.artistId ?? '').trim(),
            name: String(artist.name ?? 'Unknown artist'),
          }))
          .filter((artist: ArtistOption) => !!artist.artistId)
          .sort((a: ArtistOption, b: ArtistOption) => a.name.localeCompare(b.name));

        this.loadingArtists = false;
      },
      error: (err: any) => {
        console.error('Failed to load artists', err);
        if (retryCount < 2) {
          setTimeout(() => this.loadArtists(retryCount + 1), 700);
          return;
        }
        this.loadingArtists = false;
        this.artistsLoadError = 'Could not load artists. Try again.';
      },
    });
  }

  private loadAlbums(retryCount: number) {
    this.loadingAlbums = true;
    this.albumsLoadError = '';

    this.contentService.getAlbums().subscribe({
      next: (res) => {
        const raw = Array.isArray(res?.items) ? res.items : [];
        this.albums = raw
          .map((album) => ({
            albumId: String(album.albumId ?? '').trim(),
            title: String(album.title ?? 'Untitled album'),
          }))
          .filter((album: AlbumOption) => !!album.albumId)
          .sort((a: AlbumOption, b: AlbumOption) => a.title.localeCompare(b.title));

        this.loadingAlbums = false;
      },
      error: (err) => {
        console.error('Failed to load albums', err);
        if (retryCount < 2) {
          setTimeout(() => this.loadAlbums(retryCount + 1), 700);
          return;
        }
        this.loadingAlbums = false;
        this.albumsLoadError = 'Could not load albums. Try again.';
      },
    });
  }

  private loadGenres(retryCount: number) {
    this.loadingGenres = true;
    this.genresLoadError = '';

    this.contentService.getDiscoverGenres().subscribe({
      next: (res) => {
        const genres = Array.isArray(res?.genres)
          ? res.genres.map((genre) => String(genre).trim()).filter(Boolean)
          : [];

        this.availableGenres = Array.from(new Set(genres)).sort((a, b) => a.localeCompare(b));
        this.loadingGenres = false;
      },
      error: (err) => {
        console.error('Failed to load genres', err);
        if (retryCount < 2) {
          setTimeout(() => this.loadGenres(retryCount + 1), 700);
          return;
        }
        this.loadingGenres = false;
        this.genresLoadError = 'Could not load genres. Try again.';
      },
    });
  }
}
