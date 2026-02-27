  import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
  import { Artist, AlbumCard, TrackCard } from '../../../models';
  import { CommonModule } from '@angular/common';
  import {ActivatedRoute, Router, RouterLink} from '@angular/router';
  import {ArtistService, UpdateArtistDTO} from '../../../services/artists.service';
  import {ContentService} from '../../../services/content.service';
  import {FormsModule} from '@angular/forms';
  import { finalize } from 'rxjs';

  @Component({
    selector: 'app-single-artist',
    standalone: true,
    imports: [CommonModule, RouterLink, FormsModule],
    templateUrl: './single-artist.html',
    styleUrl: './single-artist.css',
  })
  export class SingleArtist implements OnInit {
    loading = false;
    artist: Artist | null = null;

    allAlbums: AlbumCard[] = [];
    allTracks: TrackCard[] = [];

    // Pagination states (4 po stranici)
    albumPage = 1;
    trackPage = 1;
    pageSize = 4;

    showEditModal = false;
    genresInput = '';
    editData: UpdateArtistDTO = {
      name: '',
      biography: '',
      genres: []
    };

    constructor(private route: ActivatedRoute,    private cdr: ChangeDetectorRef, private router: Router, private artistService: ArtistService, private contentService: ContentService) {}

    ngOnInit() {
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

          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error loading artist:', err);
          alert('Could not find the artist.');
          this.router.navigate(['/']);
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

      this.cdr.detectChanges();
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

    onEdit() {
      if (!this.artist) return;

      this.editData = {
        name: this.artist.name,
        biography: this.artist.biography,
        genres: [...(this.artist.genres || [])]
      };

      this.genresInput = this.editData.genres.join(', ');
      this.showEditModal = true;
    }

    closeModal() {
      this.showEditModal = false;
    }

    isFormValid(): boolean {
      return (
        this.editData.name.trim().length > 0 &&
        this.editData.biography.trim().length > 0 &&
        this.genresInput.trim().length > 0
      );
    }

    submitEdit() {
      if (!this.isFormValid() || !this.artist) return;

      this.loading = true; // Pokreni spiner

      const finalGenres = this.genresInput
        .split(',')
        .map(g => g.trim())
        .filter(g => g !== '');

      const payload: UpdateArtistDTO = {
        name: this.editData.name,
        biography: this.editData.biography,
        genres: finalGenres
      };

      this.artistService.updateArtist(this.artist.artistId, payload)
        .pipe(
          finalize(() => {
            this.loading = false;
          })
        )
        .subscribe({
          next: (updatedArtist: any) => {
            if (this.artist) {
              this.artist.name = payload.name;
              this.artist.biography = payload.biography;
              this.artist.genres = payload.genres;
            }

            this.showEditModal = false;
            this.closeAndResetForm();
            alert('Artist updated successfully!');
            this.cdr.detectChanges();
          },
          error: (err) => {
            console.error('Update error:', err);
            alert('Failed to update artist.');
            this.cdr.detectChanges();
          }
        });
    }

    private closeAndResetForm() {
      this.showEditModal = false;
      this.loading = false;
      this.editData = {
        name: '',
        biography: '',
        genres: []
      };
      this.genresInput = '';
      this.cdr.detectChanges(); // Finalno forsiranje
    }
  }


