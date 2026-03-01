import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { AlbumCard, ArtistCard, TrackCard } from '../../../models';
import { RouterLink } from '@angular/router';
import { ArtistService } from '../../../services/artists.service';
import { ContentService } from '../../../services/content.service';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-admin-home-dashboard',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './admin-home-dashboard.html',
  styleUrl: './admin-home-dashboard.css',
})
export class AdminHomeDashboard implements OnInit {
  albums: AlbumCard[] = [];
  tracks: TrackCard[] = [];
  artists: ArtistCard[] = [];

  private artistNameById: Record<string, string> = {};

  trackPage = 1;
  albumPage = 1;
  artistPage = 1;
  pageSize = 10;

  isDialogOpen = false;
  currentStep = 1;
  selectedType: 'artist' | 'track' | 'album' | null = null;

  imagePreview: string | null = null;
  selectedFile: File | null = null;


  artistForm = {
    name: '',
    biography: '',
    imageUrl: ''
  };

  albumForm = {
    title: '',
    releaseDate: '',
    imageUrl: '',
  };

  trackForm = {
    title: '',
    albumId: '',
  };

  selectedAlbumArtistIds: string[] = [];
  selectedTrackArtistIds: string[] = [];
  availableGenres: string[] = [];
  selectedArtistGenreIds: string[] = [];
  selectedAlbumGenreIds: string[] = [];
  selectedTrackGenreIds: string[] = [];
  customArtistGenreInput = '';
  customAlbumGenreInput = '';
  customTrackGenreInput = '';

  selectedTrackAudioFile: File | null = null;
  selectedTrackImageFile: File | null = null;
  trackImagePreview: string | null = null;


  loading = false;

  constructor(
    private artistService: ArtistService,
    private cdr: ChangeDetectorRef,
    private contentService: ContentService
  ) {}

  ngOnInit() {
    this.loadTracks();
    this.loadAlbums();
    this.loadArtists();
    this.loadGenres();
  }

  private loadTracks() {
    this.contentService.getTracks().subscribe({
      next: (res) => {
        this.tracks = (res.items ?? []).map((t) => ({
          trackId: t.trackId,
          title: t.title,
          artistIds: this.normalizeArtistIds(t.artistIds),
          imageUrl: t.imageUrl,
        }));
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load tracks:', err);
        this.tracks = [];
        this.cdr.detectChanges();
      },
    });
  }

  private loadAlbums() {
    this.contentService.getAlbums().subscribe({
      next: (res) => {
        this.albums = (res.items ?? []).map((a) => ({
          albumId: a.albumId,
          title: a.title,
          artistIds: this.normalizeArtistIds(a.artistIds),
          imageUrl: a.imageUrl,
        }));
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load albums:', err);
        this.albums = [];
        this.cdr.detectChanges();
      },
    });
  }

  private loadArtists() {
    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        this.artists = (res.items ?? []).map((a: any) => ({
          artistId: a.artistId,
          name: a.name,
          imageUrl: a.imageUrl,
        }));

        this.artistNameById = {};
        for (const a of this.artists) {
          this.artistNameById[a.artistId] = a.name;
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load artists:', err);
        this.artists = [];
        this.artistNameById = {};
        this.cdr.detectChanges();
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
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load genres:', err);
      },
    });
  }



  get pagedTracks() {
    return this.tracks.slice(
      (this.trackPage - 1) * this.pageSize,
      this.trackPage * this.pageSize
    );
  }

  get pagedAlbums() {
    return this.albums.slice(
      (this.albumPage - 1) * this.pageSize,
      this.albumPage * this.pageSize
    );
  }

  get pagedArtists() {
    return this.artists.slice(
      (this.artistPage - 1) * this.pageSize,
      this.artistPage * this.pageSize
    );
  }

  nextPage(section: string) {
    if (section === 'tracks' && this.trackPage * this.pageSize < this.tracks.length) this.trackPage++;
    if (section === 'albums' && this.albumPage * this.pageSize < this.albums.length) this.albumPage++;
    if (section === 'artists' && this.artistPage * this.pageSize < this.artists.length) this.artistPage++;
  }

  prevPage(section: string) {
    if (section === 'tracks' && this.trackPage > 1) this.trackPage--;
    if (section === 'albums' && this.albumPage > 1) this.albumPage--;
    if (section === 'artists' && this.artistPage > 1) this.artistPage--;
  }

  private normalizeArtistIds(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (value instanceof Set) return Array.from(value).map(String);
    if (typeof value === 'string') return [value];
    return [];
  }

getArtistNames(artistIds: unknown) {
  const ids = this.normalizeArtistIds(artistIds);
  if (!ids.length) return 'Unknown Artist';

  const names = ids.map((id) => this.artistNameById[id] ?? id);
  return names.join(', ');
}


  openAddContentDialog() {
    this.isDialogOpen = true;
    this.currentStep = 1;
    this.selectedType = null;
  }

  closeDialog() {
    this.closeAndResetForm();
  }

  selectType(type: 'artist' | 'track' | 'album') {
    this.selectedType = type;
    this.selectedFile = null;
    this.imagePreview = null;

    if (type === 'artist') {
      this.currentStep = 2;
      return;
    }

    if (type === 'track') {
      this.currentStep = 4;
      return;
    }

    if (type === 'album') {
      this.currentStep = 3;
      return;
    }
  }

  async onSubmitArtist() {
    if (!this.artistForm.name.trim() || this.selectedArtistGenreIds.length === 0) return;

    this.loading = true;
    let finalImageUrl = this.artistForm.imageUrl.trim();
    try{

      if (this.selectedFile) {

        const ext = this.selectedFile.name.split('.').pop() || 'jpg';
        const type = this.selectedFile.type;
        const folder = 'images/artists';
        console.log(ext, type, folder)
        const presign = await firstValueFrom(this.contentService.getPresignedUrl(ext, type, folder));
        console.log(presign);
        const uploadResponse = await fetch(presign.uploadUrl, {
          method: 'PUT',
          body: this.selectedFile,
          headers: {
            'Content-Type': type,
          },
        });

        if (!uploadResponse.ok) throw new Error('S3 Image upload failed');

        finalImageUrl = presign.uploadUrl.split('?')[0];
      }

      const payload = {
        name: this.artistForm.name,
        biography: this.artistForm.biography,
        genres: this.selectedArtistGenreIds,
        imageUrl: finalImageUrl || undefined
      };

      console.log(payload);

      await firstValueFrom(this.artistService.createArtist(payload));

      alert('Artist created successfully!');
      this.closeAndResetForm();
      this.loadArtists();
      this.cdr.detectChanges();
    }catch (error) {
      console.error("Creation error:", error);
      alert("Failed to create artist or upload image.");
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  private closeAndResetForm() {
    this.isDialogOpen = false;
    this.currentStep = 1;
    this.selectedType = null;
    this.selectedFile = null;
    this.imagePreview = null;
    this.selectedAlbumArtistIds = [];
    this.selectedTrackArtistIds = [];
    this.selectedArtistGenreIds = [];
    this.selectedAlbumGenreIds = [];
    this.selectedTrackGenreIds = [];
    this.customArtistGenreInput = '';
    this.customAlbumGenreInput = '';
    this.customTrackGenreInput = '';
    this.selectedTrackAudioFile = null;
    this.selectedTrackImageFile = null;
    this.trackImagePreview = null;
    this.artistForm = {
      name: '',
      biography: '',
      imageUrl: ''
    };
    this.albumForm = {
      title: '',
      releaseDate: '',
      imageUrl: '',
    };
    this.trackForm = {
      title: '',
      albumId: '',
    };
  }

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.selectedFile = file;
      const reader = new FileReader();
      reader.onload = () => (this.imagePreview = reader.result as string);
      reader.readAsDataURL(file);
    }
  }

  removeFile() {
    this.selectedFile = null;
    this.imagePreview = null;
  }

  onAlbumArtistCheckboxChange(artistId: string, checked: boolean) {
    if (checked) {
      if (!this.selectedAlbumArtistIds.includes(artistId)) {
        this.selectedAlbumArtistIds = [...this.selectedAlbumArtistIds, artistId];
      }
      return;
    }

    this.selectedAlbumArtistIds = this.selectedAlbumArtistIds.filter((id) => id !== artistId);
  }

  isAlbumArtistSelected(artistId: string): boolean {
    return this.selectedAlbumArtistIds.includes(artistId);
  }

  onArtistGenreToggle(genre: string, checked: boolean) {
    if (checked) {
      if (!this.selectedArtistGenreIds.includes(genre)) {
        this.selectedArtistGenreIds = [...this.selectedArtistGenreIds, genre];
      }
      return;
    }

    this.selectedArtistGenreIds = this.selectedArtistGenreIds.filter((item) => item !== genre);
  }

  isArtistGenreSelected(genre: string): boolean {
    return this.selectedArtistGenreIds.includes(genre);
  }

  addCustomArtistGenre() {
    const genre = this.customArtistGenreInput.trim();
    if (!genre) return;

    if (!this.availableGenres.includes(genre)) {
      this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
    }

    if (!this.selectedArtistGenreIds.includes(genre)) {
      this.selectedArtistGenreIds = [...this.selectedArtistGenreIds, genre];
    }

    this.customArtistGenreInput = '';
  }

  onAlbumGenreToggle(genre: string, checked: boolean) {
    if (checked) {
      if (!this.selectedAlbumGenreIds.includes(genre)) {
        this.selectedAlbumGenreIds = [...this.selectedAlbumGenreIds, genre];
      }
      return;
    }

    this.selectedAlbumGenreIds = this.selectedAlbumGenreIds.filter((item) => item !== genre);
  }

  isAlbumGenreSelected(genre: string): boolean {
    return this.selectedAlbumGenreIds.includes(genre);
  }

  addCustomAlbumGenre() {
    const genre = this.customAlbumGenreInput.trim();
    if (!genre) return;

    if (!this.availableGenres.includes(genre)) {
      this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
    }

    if (!this.selectedAlbumGenreIds.includes(genre)) {
      this.selectedAlbumGenreIds = [...this.selectedAlbumGenreIds, genre];
    }

    this.customAlbumGenreInput = '';
  }

  onTrackArtistCheckboxChange(artistId: string, checked: boolean) {
    if (checked) {
      if (!this.selectedTrackArtistIds.includes(artistId)) {
        this.selectedTrackArtistIds = [...this.selectedTrackArtistIds, artistId];
      }
      return;
    }

    this.selectedTrackArtistIds = this.selectedTrackArtistIds.filter((id) => id !== artistId);
  }

  isTrackArtistSelected(artistId: string): boolean {
    return this.selectedTrackArtistIds.includes(artistId);
  }

  onTrackGenreToggle(genre: string, checked: boolean) {
    if (checked) {
      if (!this.selectedTrackGenreIds.includes(genre)) {
        this.selectedTrackGenreIds = [...this.selectedTrackGenreIds, genre];
      }
      return;
    }

    this.selectedTrackGenreIds = this.selectedTrackGenreIds.filter((item) => item !== genre);
  }

  isTrackGenreSelected(genre: string): boolean {
    return this.selectedTrackGenreIds.includes(genre);
  }

  addCustomTrackGenre() {
    const genre = this.customTrackGenreInput.trim();
    if (!genre) return;

    if (!this.availableGenres.includes(genre)) {
      this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
    }

    if (!this.selectedTrackGenreIds.includes(genre)) {
      this.selectedTrackGenreIds = [...this.selectedTrackGenreIds, genre];
    }

    this.customTrackGenreInput = '';
  }

  onTrackAudioSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    this.selectedTrackAudioFile = input.files?.[0] ?? null;
  }

  onTrackImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.selectedTrackImageFile = file;

    if (!file) {
      this.trackImagePreview = null;
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      this.trackImagePreview = reader.result as string;
      this.cdr.detectChanges();
    };
    reader.readAsDataURL(file);
  }

  removeTrackImage() {
    this.selectedTrackImageFile = null;
    this.trackImagePreview = null;
  }

  async onSubmitTrack() {
    if (!this.selectedTrackAudioFile || !this.trackForm.title.trim() || this.selectedTrackArtistIds.length === 0) {
      alert('Title, at least one artist and audio file are required.');
      return;
    }

    this.loading = true;

    try {
      const extension = this.selectedTrackAudioFile.name.split('.').pop() || 'mp3';
      const contentType = this.selectedTrackAudioFile.type || 'audio/mpeg';
      const folder = 'tracks';
      const presign = await firstValueFrom(this.contentService.getPresignedUrl(extension, contentType, folder));

      const uploadResponse = await fetch(presign.uploadUrl, {
        method: 'PUT',
        body: this.selectedTrackAudioFile,
        headers: {
          'Content-Type': contentType,
        },
      });

      if (!uploadResponse.ok) throw new Error('S3 upload failed');

      let finalTrackImageUrl: string | undefined = undefined;
      if (this.selectedTrackImageFile) {
        const imageExt = this.selectedTrackImageFile.name.split('.').pop() || 'jpg';
        const imageType = this.selectedTrackImageFile.type || 'image/jpeg';
        const imageFolder = 'images/tracks';
        const imagePresign = await firstValueFrom(
          this.contentService.getPresignedUrl(imageExt, imageType, imageFolder)
        );

        const imageUploadResponse = await fetch(imagePresign.uploadUrl, {
          method: 'PUT',
          body: this.selectedTrackImageFile,
          headers: {
            'Content-Type': imageType,
          },
        });

        if (!imageUploadResponse.ok) throw new Error('S3 track image upload failed');
        finalTrackImageUrl = imagePresign.uploadUrl.split('?')[0];
      }

      await firstValueFrom(
        this.contentService.completeUpload({
          title: this.trackForm.title.trim(),
          s3Key: presign.s3Key,
          artistIds: this.selectedTrackArtistIds,
          genreIds: this.selectedTrackGenreIds,
          albumId: this.trackForm.albumId || undefined,
          imageUrl: finalTrackImageUrl,
          filename: this.selectedTrackAudioFile.name,
          fileType: contentType,
          fileSize: this.selectedTrackAudioFile.size,
          fileCreatedAt: undefined,
          fileLastModified: new Date(this.selectedTrackAudioFile.lastModified).toISOString(),
        })
      );

      alert('Track created successfully!');
      this.closeAndResetForm();
      this.loadTracks();
      this.cdr.detectChanges();
    } catch (error) {
      console.error('Track creation failed:', error);
      alert('Failed to create track.');
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  async onSubmitAlbum() {
    if (!this.albumForm.title.trim() || this.selectedAlbumArtistIds.length === 0) {
      return;
    }

    this.loading = true;
    let finalImageUrl = this.albumForm.imageUrl.trim();

    try {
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

        if (!uploadResponse.ok) throw new Error('S3 album image upload failed');
        finalImageUrl = presign.uploadUrl.split('?')[0];
      }

      await firstValueFrom(
        this.contentService.createAlbum({
          title: this.albumForm.title.trim(),
          artistIds: this.selectedAlbumArtistIds,
          genreIds: this.selectedAlbumGenreIds,
          releaseDate: this.albumForm.releaseDate || undefined,
          imageUrl: finalImageUrl || undefined,
        })
      );

      alert('Album created successfully!');
      this.closeAndResetForm();
      this.loadAlbums();
      this.cdr.detectChanges();
    } catch (error) {
      console.error('Album creation failed:', error);
      alert('Failed to create album.');
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

}
