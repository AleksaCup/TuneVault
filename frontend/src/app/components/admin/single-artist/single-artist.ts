import { Component, OnInit } from '@angular/core';
import { Artist, AlbumCard, TrackCard } from '../../../models';
import { CommonModule } from '@angular/common';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {ArtistService} from '../../../services/artists.service';
import {ContentService} from '../../../services/content.service';

@Component({
  selector: 'app-single-artist',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './single-artist.html',
  styleUrl: './single-artist.css',
})
export class SingleArtist implements OnInit {

  artist: Artist | null = null;

  allAlbums: AlbumCard[] = [];
  allTracks: TrackCard[] = [];

  // Pagination states (4 po stranici)
  albumPage = 1;
  trackPage = 1;
  pageSize = 4;

  constructor(private route: ActivatedRoute, private router: Router, private artistService: ArtistService, private contentService: ContentService
  ) {}

  ngOnInit() {
    console.log("upao")
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadArtistData(id);
      }
    });
  }


  loadArtistData(id: string) {
    this.artistService.getArtist(id).subscribe({
      next: (data: Artist) => {
        this.artist = data;

        console.log('Artist loaded:', this.artist);
      },
      error: (err) => {
        console.error('Error loading artist:', err);
        alert('Could not find the artist.');
        this.router.navigate(['/artists']); // Vrati korisnika nazad ako umetnik ne postoji
      }
    });

    this.contentService.getAlbumsByArtist(id).subscribe({
      next: (albums) => {
        this.allAlbums = albums.map(a => ({
          albumId: a.albumId,
          title: a.title,
          imageUrl: a.imageUrl || 'assets/default-album.png',
          artistIds: a.artistIds
        }));
      },
      error: (err) => console.error('Error loading albums:', err)
    });

    this.contentService.getTracksByArtist(id).subscribe({
      next: (tracks) => {
        this.allTracks = tracks.map(a => ({
          trackId: a.trackId,
          title: a.title,
          imageUrl: a.imageUrl || 'assets/default-track.png',
          artistIds: a.artistIds
        }));
      },
      error: (err) => console.error('Error loading tracks:', err)
    });

  }

  onDelete() {
    if (!this.artist) return;

    if (confirm(`Are you sure you want to delete ${this.artist.name}?`)) {
      this.artistService.deleteArtist(this.artist.artistId).subscribe({
        next: () => {
          alert('Artist deleted!');
          this.router.navigate(['/admin-home-dashboard']);
        },
        error: (err) => {
          console.error(err);
          alert('Failed to delete artist.');
        }
      });
    }
  }

  onEdit() {
    this.router.navigate(['/admin/artists/edit', this.artist?.artistId]);
  }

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



}
