import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ContentService, DiscoverArtistDTO, DiscoverTrackDTO } from '../../services/content.service';

@Component({
  selector: 'app-discover',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './discover.html',
  styleUrl: './discover.css',
})
export class Discover implements OnInit {
  genres: string[] = [];
  artists: DiscoverArtistDTO[] = [];
  tracks: DiscoverTrackDTO[] = [];

  selectedGenre = '';
  selectedArtistId = '';

  loadingGenres = false;
  loadingArtists = false;
  loadingTracks = false;

  constructor(private contentService: ContentService) {}

  ngOnInit(): void {
    this.loadGenres();
  }

  private loadGenres(): void {
    this.loadingGenres = true;
    this.contentService.getDiscoverGenres().subscribe({
      next: (res) => {
        this.genres = res.genres ?? [];
        this.loadingGenres = false;
      },
      error: (err) => {
        console.error('Failed to load genres', err);
        this.loadingGenres = false;
      },
    });
  }

  onGenreChange(): void {
    this.selectedArtistId = '';
    this.artists = [];
    this.tracks = [];

    if (!this.selectedGenre) return;

    this.loadingArtists = true;
    this.contentService.getDiscoverArtistsByGenre(this.selectedGenre).subscribe({
      next: (res) => {
        this.artists = res.artists ?? [];
        this.loadingArtists = false;
      },
      error: (err) => {
        console.error('Failed to load artists by genre', err);
        this.loadingArtists = false;
      },
    });
  }

  onArtistChange(): void {
    this.tracks = [];
    if (!this.selectedArtistId) return;

    this.loadingTracks = true;
    this.contentService.getDiscoverTracksByArtist(this.selectedArtistId).subscribe({
      next: (res) => {
        this.tracks = res.tracks ?? [];
        this.loadingTracks = false;
      },
      error: (err) => {
        console.error('Failed to load tracks by artist', err);
        this.loadingTracks = false;
      },
    });
  }

  getArtistNames(value: unknown): string {
    if (Array.isArray(value)) return value.map(String).join(', ');
    if (value instanceof Set) return Array.from(value).map(String).join(', ');
    if (typeof value === 'string') return value;
    return 'Unknown artist';
  }

  getTrackId(track: any, index: number): string {
    return String(track.trackId ?? track.contentId ?? `track-${index}`);
  }

}
