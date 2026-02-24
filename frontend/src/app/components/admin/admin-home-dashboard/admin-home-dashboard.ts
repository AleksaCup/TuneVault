import { Component, OnInit } from '@angular/core';
import { AlbumCard, ArtistCard, TrackCard } from '../../../models';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-admin-home-dashboard',
  standalone: true,
  imports: [RouterLink],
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
    console.log('Add content triggered');
  }
}
