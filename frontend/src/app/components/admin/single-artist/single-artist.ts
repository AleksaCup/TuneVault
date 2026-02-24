import { Component, OnInit } from '@angular/core';
import { Artist, AlbumCard, TrackCard } from '../../../models';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-single-artist',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './single-artist.html',
  styleUrl: './single-artist.css',
})
export class SingleArtist implements OnInit {
  artist: Artist = {
    artistId: 'ar1',
    name: 'M83',
    biography: 'M83 is the musical project of French musician Anthony Gonzalez. Named after a spiral galaxy, the project is known for its shoegaze-influenced synth-pop sound.',
    genres: ['Electronic', 'Synth-pop', 'Dream Pop'],
    createdAt: new Date().toISOString()
  };

  // Podaci
  allAlbums: AlbumCard[] = [
    { albumId: 'al1', title: 'Hurry Up, We\'re Dreaming', artistIds: ['ar1'], imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=500&q=80' },
    { albumId: 'al2', title: 'Before the Dawn Heals Us', artistIds: ['ar1'], imageUrl: 'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=500&q=80' }
  ];

  allTracks: TrackCard[] = [
    { trackId: 't1', title: 'Midnight City', artistIds: ['ar1'], imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=500&q=80' },
    { trackId: 't2', title: 'Wait', artistIds: ['ar1'], imageUrl: 'https://images.unsplash.com/photo-1514525253344-f85653b7419f?w=500&q=80' }
  ];

  // Pagination states (4 po stranici)
  albumPage = 1;
  trackPage = 1;
  pageSize = 4;

  ngOnInit() {}

  // Getters za prikazivanje samo 4 elementa
  get pagedAlbums() {
    const start = (this.albumPage - 1) * this.pageSize;
    return this.allAlbums.slice(start, start + this.pageSize);
  }

  get pagedTracks() {
    const start = (this.trackPage - 1) * this.pageSize;
    return this.allTracks.slice(start, start + this.pageSize);
  }

  nextPage(type: 'album' | 'track') {
    if (type === 'album' && this.albumPage * this.pageSize < this.allAlbums.length) this.albumPage++;
    if (type === 'track' && this.trackPage * this.pageSize < this.allTracks.length) this.trackPage++;
  }

  prevPage(type: 'album' | 'track') {
    if (type === 'album' && this.albumPage > 1) this.albumPage--;
    if (type === 'track' && this.trackPage > 1) this.trackPage--;
  }

  onEdit() { console.log('Edit'); }
  onDelete() { console.log('Delete'); }
}
