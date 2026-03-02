  import {ChangeDetectorRef, Component, HostListener, OnInit} from '@angular/core';
  import { Artist, AlbumCard, TrackCard } from '../../../models';
  import { CommonModule } from '@angular/common';
  import {ActivatedRoute, Router, RouterLink} from '@angular/router';
  import {ArtistService, UpdateArtistDTO} from '../../../services/artists.service';
  import {ContentService} from '../../../services/content.service';
  import {FormsModule} from '@angular/forms';
  import {finalize, firstValueFrom} from 'rxjs';
  import {SubscriptionService} from '../../../services/subscriptions.service';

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

    isAdmin = false;

    showEditModal = false;
    availableGenres: string[] = [];
    customGenreInput = '';
    editData: UpdateArtistDTO = {
      name: '',
      biography: '',
      genres: [],
      imageUrl: '',
    };

    selectedFile: File | null = null;
    imagePreview: string | null = null;

    isSubscribed: boolean = false;
    subscribingArtist: boolean = false;

    subscribedGenres: Set<string> = new Set();
    subscribingGenreName: string | null = null;
    openGenreActionFor: string | null = null;
    private currentArtistId = '';


    constructor(private route: ActivatedRoute,    private cdr: ChangeDetectorRef, private router: Router, private artistService: ArtistService, private subscriptionService: SubscriptionService, private contentService: ContentService) {}

    ngOnInit() {
      this.route.paramMap.subscribe(params => {
        const id = params.get('id');
        if (id) {
          this.currentArtistId = id;
          this.detectAdminRole();
          this.loadGenres();
          this.loadArtistData(id);
        }
      });
    }


    loadArtistData(id: string) {
      this.artistService.getArtist(id).subscribe({
        next: (data: Artist) => {
          this.artist = data;
          console.log(this.artist.imageUrl)
          if (!this.isAdmin) {
            this.loadCurrentSubscriptions();
          }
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
        genres: [...(this.artist.genres || [])],
        imageUrl: this.artist.imageUrl ?? ''
      };

      this.mergeGenresFromArtist();
      this.showEditModal = true;
    }

    closeModal() {
      this.showEditModal = false;
    }

    isFormValid(): boolean {
      return (
        this.editData.name.trim().length > 0 &&
        this.editData.biography.trim().length > 0 &&
        this.editData.genres.length > 0
      );
    }

    async submitEdit() {
      if (!this.isFormValid() || !this.artist) return;

      this.loading = true;
      let finalImageUrl = this.artist.imageUrl;

      try {
        if (this.selectedFile) {
          const extension = this.selectedFile.name.split('.').pop() || 'jpg';
          const contentType = this.selectedFile.type || 'image/jpeg';
          const folder = 'images/artists';

          const presign = await firstValueFrom(this.contentService.getPresignedUrl(extension, contentType, folder));

          const uploadResponse = await fetch(presign.uploadUrl, {
            method: 'PUT',
            body: this.selectedFile,
            headers: {
              'Content-Type': contentType,
            },
          });

          if (!uploadResponse.ok) throw new Error('S3 upload failed');
          finalImageUrl = presign.uploadUrl.split('?')[0];
        }
        const payload: UpdateArtistDTO & { imageUrl?: string } = {
          name: this.editData.name,
          biography: this.editData.biography,
          genres: this.editData.genres,
          imageUrl: finalImageUrl ?? ''
        };

        this.artistService.updateArtist(this.artist.artistId, payload)
          .pipe(finalize(() => this.loading = false))
          .subscribe({
            next: () => {
              if (this.artist) {
                this.artist.name = payload.name;
                this.artist.biography = payload.biography;
                this.artist.genres = payload.genres;
                this.artist.imageUrl = finalImageUrl;
              }
              this.closeAndResetForm();
              setTimeout(() => alert('Artist updated successfully!'), 100);
            },
            error: (err) => {
              console.error('Update error:', err);
              alert('Failed to update artist.');
            }
          });

      } catch (error) {
        console.error("Image upload error:", error);
        alert("Error uploading image.");
        this.loading = false;
      }
    }

    private closeAndResetForm() {
      this.showEditModal = false;
      this.loading = false;
      this.selectedFile = null;
      this.imagePreview = null;
      this.editData = { name: '', biography: '', genres: [] , imageUrl: ''};
      this.customGenreInput = '';
      this.cdr.detectChanges();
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

    detectAdminRole() {
      this.contentService.getIdTokenClaims().subscribe((claims: any) => {
        const raw = claims?.['cognito:groups'];
        const groups = Array.isArray(raw)
          ? raw
          : typeof raw === 'string'
            ? raw.split(',').map((x: string) => x.trim())
            : [];
        this.isAdmin = groups.includes('Admin');
        if (!this.isAdmin) {
          this.loadCurrentSubscriptions();
        } else {
          this.isSubscribed = false;
          this.subscribedGenres = new Set();
        }
      });
    }

    toggleSubscribe() {
      if (!this.artist?.artistId) return;
      this.subscribingArtist = true;

      this.subscriptionService.toggleSubscription(this.artist.artistId, 'ARTIST').subscribe({
        next: (res: any) => {
          this.isSubscribed = res.subscribed;
          this.subscribingArtist = false;
          this.cdr.detectChanges();
        },
        error: () => this.subscribingArtist = false
      });
    }

    toggleGenreSubscribe(genre: string) {
      if (this.isAdmin) return;
      this.subscribingGenreName = genre;

      this.subscriptionService.toggleSubscription(genre, 'GENRE').subscribe({
        next: (res: any) => {
          if (res.subscribed) {
            this.subscribedGenres.add(genre);
          } else {
            this.subscribedGenres.delete(genre);
          }
          this.subscribingGenreName = null;
          this.cdr.detectChanges();
        },
        error: () => this.subscribingGenreName = null
      });
    }

    isSubscribedTo(genre: string): boolean {
      return this.subscribedGenres.has(genre);
    }

    toggleGenreActionMenu(genre: string, event?: Event) {
      event?.stopPropagation();
      this.openGenreActionFor = this.openGenreActionFor === genre ? null : genre;
      this.cdr.detectChanges();
    }

    closeGenreActionMenu(event?: Event) {
      event?.stopPropagation();
      this.openGenreActionFor = null;
      this.cdr.detectChanges();
    }

    @HostListener('document:click')
    onDocumentClick() {
      if (this.openGenreActionFor) {
        this.openGenreActionFor = null;
        this.cdr.detectChanges();
      }
    }

    onEditGenreToggle(genre: string, checked: boolean) {
      if (checked) {
        if (!this.editData.genres.includes(genre)) {
          this.editData.genres = [...this.editData.genres, genre];
        }
        return;
      }

      this.editData.genres = this.editData.genres.filter((item) => item !== genre);
    }

    isEditGenreSelected(genre: string): boolean {
      return this.editData.genres.includes(genre);
    }

    addCustomGenre() {
      const genre = this.customGenreInput.trim();
      if (!genre) return;

      if (!this.availableGenres.includes(genre)) {
        this.availableGenres = [...this.availableGenres, genre].sort((a, b) => a.localeCompare(b));
      }

      if (!this.editData.genres.includes(genre)) {
        this.editData.genres = [...this.editData.genres, genre];
      }

      this.customGenreInput = '';
    }

    private loadGenres() {
      this.contentService.getDiscoverGenres().subscribe({
        next: (res) => {
          const genres = Array.isArray(res?.genres)
            ? res.genres.map((genre) => String(genre).trim()).filter(Boolean)
            : [];

          this.availableGenres = Array.from(new Set(genres)).sort((a, b) => a.localeCompare(b));
          this.mergeGenresFromArtist();
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Failed to load genres', err);
        },
      });
    }

    private mergeGenresFromArtist() {
      const merged = new Set<string>([...this.availableGenres, ...(this.editData.genres ?? [])]);
      this.availableGenres = Array.from(merged).sort((a, b) => a.localeCompare(b));
    }

    private loadCurrentSubscriptions() {
      this.subscriptionService.getUsersSubscriptions().subscribe({
        next: (res: any) => {
          const items = Array.isArray(res?.items) ? res.items : [];

          const subscribedGenreIds = items
            .filter((item: any) => String(item?.type ?? '').toUpperCase() === 'GENRE')
            .map((item: any) => String(item?.contentId ?? '').trim())
            .filter(Boolean);
          this.subscribedGenres = new Set(subscribedGenreIds);

          if (this.currentArtistId) {
            this.isSubscribed = items.some((item: any) => {
              const type = String(item?.type ?? '').toUpperCase();
              const contentId = String(item?.contentId ?? '').trim();
              return type === 'ARTIST' && contentId === this.currentArtistId;
            });
          }

          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Failed to load subscriptions', err);
        },
      });
    }
  }
