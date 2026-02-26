import { Component, OnInit } from '@angular/core';
import { Track } from '../../../models';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { ContentService } from '../../../services/content.service';
import { ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArtistService } from '../../../services/artists.service';

@Component({
  selector: 'app-single-track',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './single-track.html',
  styleUrl: './single-track.css',
})
export class SingleTrack implements OnInit {
  track: Track = {
    trackId: '',
    title: '',
    artistIds: [],
    genreIds: [],
    contentId: '',
  };

  loading = true;
  streamUrl = '';
  loadingStream = false;

  artistNames: string[] = [];
  private artistNameById: Record<string, string> = {};


  // update track
  isAdmin = false;

  isEditing = false;
  editForm = {
    title: '',
    artistIdsRaw: '',
    genreIdsRaw: '',
    albumId: '',
    imageUrl: '',
  };
  saving = false;

  constructor(
    private route: ActivatedRoute,
    private contentService: ContentService,
    private artistService: ArtistService,
    private cdr: ChangeDetectorRef,
    private router: Router,
  ) {}

ngOnInit() {
  this.detectAdminRole();
  this.loadArtistsMap();
  console.log('SingleTrack init');
  const id = this.route.snapshot.paramMap.get('id');
  console.log('route id:', id);

  if (!id) {
    this.loading = false;
    return;
  }

  this.contentService.getContentById(id).subscribe({
    next: (res) => {
      console.log('content response:', res);
      const item = res.item;
      this.track = {
        trackId: item.trackId,
        title: item.title,
        artistIds: item.artistIds ?? [],
        genreIds: item.genreIds ?? [],
        imageUrl: item.imageUrl,
        contentId: item.contentId,
      };
      this.syncArtistNames();

      this.editForm = {
        title: this.track.title ?? '',
        artistIdsRaw: (this.track.artistIds ?? []).join(', '),
        genreIdsRaw: (this.track.genreIds ?? []).join(', '),
        albumId: (this.track as any).albumId ?? '',
        imageUrl: this.track.imageUrl ?? '',
      };

      console.log('track.contentId:', this.track.contentId);
      this.loading = false;
      this.cdr.detectChanges();
      this.loadStream();
    },
    error: (err) => {
      console.error('getContentById error:', err);
      this.loading = false;
    },
  });
}

  onEdit() {
    this.editForm = {
      title: this.track.title ?? '',
      artistIdsRaw: (this.track.artistIds ?? []).join(', '),
      genreIdsRaw: (this.track.genreIds ?? []).join(', '),
      albumId: (this.track as any).albumId ?? '',
      imageUrl: this.track.imageUrl ?? '',
    };
    this.isEditing = true;
  }


  cancelEdit() {
    this.isEditing = false;
  }

  saveEdit() {
    if (!this.track.trackId) return;

    const artistIds = this.editForm.artistIdsRaw.split(',').map(x => x.trim()).filter(Boolean);
    const genreIds = this.editForm.genreIdsRaw.split(',').map(x => x.trim()).filter(Boolean);

    this.saving = true;
    this.contentService.updateTrack(this.track.trackId, {
      title: this.editForm.title.trim(),
      artistIds,
      genreIds,
      albumId: this.editForm.albumId.trim(),
      imageUrl: this.editForm.imageUrl.trim(),
    }).subscribe({
      next: () => {
        this.track = {
          ...this.track,
          title: this.editForm.title.trim(),
          artistIds,
          genreIds,
          imageUrl: this.editForm.imageUrl.trim() || undefined,
        };
        this.isEditing = false;
        this.saving = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Update track failed', err);
        this.saving = false;
        alert('Failed to update track');
      },
    });
  }



  onDelete() {
    if (!this.track?.trackId) return;
    if (!confirm('Delete this track?')) return;

    this.contentService.deleteTrack(this.track.trackId).subscribe({
      next: () => {
        alert('Track deleted');
        this.router.navigate(['/admin-home-dashboard']);
      },
      error: (err) => {
        console.error('Delete failed', err);
        alert('Failed to delete track');
      },
    });
  }


  loadStream() {
    if (!this.track?.contentId) return;
    this.loadingStream = true;

    this.contentService.getStreamUrl(this.track.contentId).subscribe({
      next: (res) => {
        this.streamUrl = res.streamUrl;
        this.loadingStream = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load stream URL', err);
        this.loadingStream = false;
        this.cdr.detectChanges();
      },
    });
  }

  private loadArtistsMap() {
    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        const items = Array.isArray(res?.items) ? res.items : [];
        this.artistNameById = {};
        for (const a of items) {
          this.artistNameById[String(a.artistId)] = String(a.name ?? 'Unknown artist');
        }
        this.syncArtistNames();
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Failed to load artists map', err),
    });
  }

  private syncArtistNames() {
    this.artistNames = (this.track.artistIds ?? []).map(
      (id) => this.artistNameById[id] ?? id
    );
  }

  // for editing 
  private detectAdminRole() {
    this.contentService.getIdTokenClaims().subscribe((claims: any) => {
      const raw = claims?.['cognito:groups'];
      const groups = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
        ? raw.split(',').map((x: string) => x.trim())
        : [];
      this.isAdmin = groups.includes('Admin');
    });
  }

}
