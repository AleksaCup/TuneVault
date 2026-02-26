import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { AlbumCard, ArtistCard, TrackCard } from '../../../models';
import { Router, RouterLink } from '@angular/router';
import { ArtistService } from '../../../services/artists.service';
import { ContentService } from '../../../services/content.service';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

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

  artistForm = {
    name: '',
    biography: '',
    genresRaw: '',
  };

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
    this.isDialogOpen = false;
    this.currentStep = 1;
    this.selectedType = null;
  }

  selectType(type: 'artist' | 'track' | 'album') {
    this.selectedType = type;

    if (type === 'artist') {
      this.currentStep = 2;
      return;
    }

      if (type === 'track') {
        this.closeDialog();
        this.router.navigate(['/upload-track']);
        return;
      }

    this.currentStep = 1;
    this.selectedType = null;
    alert(`${type} form not implemented yet`);
  }

  onSubmitArtist() {
    this.loading = true;

    const genres = this.artistForm.genresRaw
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g !== '');

    const payload = {
      name: this.artistForm.name,
      biography: this.artistForm.biography,
      genres,
    };

    this.artistService
      .createArtist(payload)
      .pipe(
        finalize(() => {
          this.loading = false;
        })
      )
      .subscribe({
        next: () => {
          this.closeAndResetForm();
          this.loadArtists();
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Actual API error:', err);
          alert('Failed to create artist. Check console or DynamoDB.');
        },
      });
  }

  private closeAndResetForm() {
    this.isDialogOpen = false;
    this.currentStep = 1;
    this.selectedType = null;
    this.artistForm = {
      name: '',
      biography: '',
      genresRaw: '',
    };
  }
}
