import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import { AlbumCard, ArtistCard, TrackCard } from '../../../models';
import { RouterLink } from '@angular/router';
import {ArtistService} from '../../../services/artists.service';
import {FormsModule} from '@angular/forms';
import {finalize} from 'rxjs';

@Component({
  selector: 'app-admin-home-dashboard',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './admin-home-dashboard.html',
  styleUrl: './admin-home-dashboard.css',
})
export class AdminHomeDashboard implements OnInit {

  // Initializing with one hardcoded example each
  albums: AlbumCard[] = [];
  tracks: TrackCard[] = [];
  artists: ArtistCard[] = [];

  // Pagination State
  trackPage = 1;
  albumPage = 1;
  artistPage = 1;
  pageSize = 10;

  //Dialog
  isDialogOpen = false;
  currentStep = 1;
  selectedType: 'artist' | 'track' | 'album' | null = null;

  //forms
  artistForm = {
    name: '',
    biography: '',
    genresRaw: ''
  };

  loading = false;

  constructor(private artistService: ArtistService,private cdr: ChangeDetectorRef) {}

  ngOnInit() {
    this.tracks = Array(12).fill(null).map((_, i) => ({
      trackId: `t${i}`,
      title: `Midnight City ${i + 1}`,
      artistIds: ['M83'],
      imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&q=80'
    }));

    this.albums = Array(11).fill(null).map((_, i) => ({
      albumId: `a${i}`,
      title: `Album Volume ${i + 1}`,
      artistIds: ['Artist X'],
      imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=300&q=80'
    }));

    this.artists = Array(15).fill(null).map((_, i) => ({
      artistId: `ar${i}`,
      name: `Artist ${i + 1}`
    }));
  }

  // Getters for paged data
  get pagedTracks() {
    return this.tracks.slice((this.trackPage - 1) * this.pageSize, this.trackPage * this.pageSize);
  }

  get pagedAlbums() {
    return this.albums.slice((this.albumPage - 1) * this.pageSize, this.albumPage * this.pageSize);
  }

  get pagedArtists() {
    return this.artists.slice((this.artistPage - 1) * this.pageSize, this.artistPage * this.pageSize);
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

  getArtistNames(artistIds: string[]) {
    return artistIds?.join(', ') || 'Unknown Artist';
  }

  openAddContentDialog() {
    this.isDialogOpen = true;
    this.currentStep = 1;
    this.selectedType = null;
  }

  closeDialog() {
    this.isDialogOpen = false;
  }

  selectType(type: 'artist' | 'track' | 'album') {
    this.selectedType = type;
    if (type === 'artist') {
      this.currentStep = 2;
    } else if(type === 'track') {
      //todo
    }else{
      //todo
    }
  }

  onSubmitArtist() {
    this.loading = true;

    const genres = this.artistForm.genresRaw
      .split(',')
      .map(g => g.trim())
      .filter(g => g !== '');

    const payload = {
      name: this.artistForm.name,
      biography: this.artistForm.biography,
      genres: genres
    };

    this.artistService.createArtist(payload)
      .pipe(
        finalize(() => {
          this.loading = false;
        })
      )
      .subscribe({
        next: (res) => {
          this.closeAndResetForm();
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Actual API error:', err);
          alert('Failed to create artist. Check console or DynamoDB.');
        }
      });
  }

  private closeAndResetForm() {
    this.isDialogOpen = false;
    this.currentStep = 1;
    this.selectedType = null;
    this.artistForm = {
      name: '',
      biography: '',
      genresRaw: ''
    };
  }
}
