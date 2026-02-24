import { Component, OnInit } from '@angular/core';
import { Track } from '../../../models';
import { CommonModule } from '@angular/common';
import {RouterLink} from '@angular/router';

@Component({
  selector: 'app-single-track',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './single-track.html',
  styleUrl: './single-track.css',
})
export class SingleTrack implements OnInit {

  // Inicijalizujemo track odmah da izbegnemo "undefined" grešku u konzoli
  track: Track = {
    trackId: 't1',
    title: 'Midnight City',
    artistIds: ['M83'],
    genreIds: ['Synth-pop', 'Indie Dance'],
    imageUrl: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=800&q=80',
    contentId: 'content-uuid-123'
  };

  constructor() {}

  ngOnInit() {
    console.log('Single Track Loaded:', this.track.title);
  }

  onEdit() {
    console.log('Edit track:', this.track.trackId);
  }

  onDelete() {
    if(confirm('Delete this track?')) {
      console.log('Deleted:', this.track.trackId);
    }
  }
}
