import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { AlbumCard, ArtistCard, TrackCard } from '../../../models';
import { Router, RouterLink } from '@angular/router';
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
    genresRaw: '',
    imageUrl: ''
  };

  albumForm = {
    title: '',
    genresRaw: '',
    releaseDate: '',
    imageUrl: '',
  };

  selectedAlbumArtistIds: string[] = [];


  loading = false;

  constructor(
    private artistService: ArtistService,
    private cdr: ChangeDetectorRef,
    private contentService: ContentService,
    private router: Router
  ) {}

  ngOnInit() {
    this.loadTracks();
    this.loadAlbums();
    this.loadArtists();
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
      this.closeDialog();
      this.router.navigate(['/upload-track']);
      return;
    }

    if (type === 'album') {
      this.currentStep = 3;
      return;
    }
  }

  async onSubmitArtist() {
    if (!this.artistForm.name.trim()) return;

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

      const genres = this.artistForm.genresRaw
        .split(',')
        .map((g) => g.trim())
        .filter((g) => g !== '');

      const payload = {
        name: this.artistForm.name,
        biography: this.artistForm.biography,
        genres,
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
    this.artistForm = {
      name: '',
      biography: '',
      genresRaw: '',
      imageUrl: ''
    };
    this.albumForm = {
      title: '',
      genresRaw: '',
      releaseDate: '',
      imageUrl: '',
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

      const genreIds = this.albumForm.genresRaw
        .split(',')
        .map((g) => g.trim())
        .filter((g) => g !== '');

      await firstValueFrom(
        this.contentService.createAlbum({
          title: this.albumForm.title.trim(),
          artistIds: this.selectedAlbumArtistIds,
          genreIds,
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
