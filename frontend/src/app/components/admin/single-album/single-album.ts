import { Component, OnInit } from '@angular/core';
import { AuthService } from '../../../auth/auth.service';
import { Album, Track } from '../../../models';
import { CommonModule } from '@angular/common';
import {RouterLink} from '@angular/router';

@Component({
  selector: 'app-single-album',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './single-album.html',
  styleUrl: './single-album.css',
})
export class SingleAlbum implements OnInit {

  album: Album = {
    albumId: 'alb-123',
    title: 'Hurry Up, We\'re Dreaming',
    artistIds: ['M83'],
    releaseDate: '2011-10-18',
    genreIds: ['Electronic', 'Synth-pop', 'Dream Pop'],
    imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=800&q=80',
    createdAt: new Date().toISOString()
  };

  albumTracks: Partial<Track>[] = [];

  constructor(private authService: AuthService) {}

  ngOnInit() {
    // Dummy tracks loading
    this.albumTracks = [
      { trackId: 't1', title: 'Intro', artistIds: ['M83'] },
      { trackId: 't2', title: 'Midnight City', artistIds: ['M83'] },
      { trackId: 't3', title: 'Reunion', artistIds: ['M83'] },
      { trackId: 't4', title: 'Wait', artistIds: ['M83'] },
      { trackId: 't5', title: 'Outro', artistIds: ['M83'] }
    ];
  }

  onEdit() {
    console.log('Edit album:', this.album.albumId);
  }

  onDelete() {
    if(confirm('Are you sure you want to delete this album?')) {
      console.log('Delete album:', this.album.albumId);
    }
  }

  getArtistNames(artistIds: string[]) {
    return artistIds?.join(', ') || 'Unknown Artist';
  }
}
