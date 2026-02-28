import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ContentService } from '../../../services/content.service';
import { ArtistService } from '../../../services/artists.service';
import { firstValueFrom } from 'rxjs';
import { FormsModule } from '@angular/forms';

type ArtistOption = {
  artistId: string;
  name: string;
};

@Component({
  selector: 'app-upload-track',
  imports: [CommonModule, FormsModule],
  standalone: true,
  templateUrl: './upload-track.html',
  styleUrl: './upload-track.css',
})
export class UploadTrack implements OnInit {
  selectedFile?: File;

  title = '';
  genreIdsRaw = '';
  albumId = '';
  imageUrl = '';

  artists: ArtistOption[] = [];
  selectedArtistIds: string[] = [];

  uploading = false;
  loadingArtists = false;

  constructor(
    private contentService: ContentService,
    private artistService: ArtistService
  ) {}

  ngOnInit(): void {
    this.loadArtists();
  }

  private loadArtists() {
    this.loadingArtists = true;
    this.artistService.getArtists().subscribe({
      next: (res: any) => {
        const raw = Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res)
          ? res
          : [];

        this.artists = raw.map((a: any) => ({
          artistId: String(a.artistId ?? ''),
          name: String(a.name ?? 'Unknown artist'),
        })).filter((a: ArtistOption) => !!a.artistId);

        this.loadingArtists = false;
      },
      error: (err: any) => {
        console.error('Failed to load artists', err);
        this.loadingArtists = false;
      },
    });
  }

  onArtistCheckboxChange(artistId: string, checked: boolean) {
    if (checked) {
      if (!this.selectedArtistIds.includes(artistId)) {
        this.selectedArtistIds = [...this.selectedArtistIds, artistId];
      }
    } else {
      this.selectedArtistIds = this.selectedArtistIds.filter((id) => id !== artistId);
    }
  }

  isArtistSelected(artistId: string): boolean {
    return this.selectedArtistIds.includes(artistId);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFile = input.files[0];
    }
  }

  async upload() {
    if (!this.selectedFile || !this.title.trim() || this.selectedArtistIds.length === 0) {
      alert('Missing required fields: file, title, and at least one artist');
      return;
    }

    const genreIds = this.genreIdsRaw
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x.length > 0);

    try {
      this.uploading = true;

      const extension = this.selectedFile.name.split('.').pop() || 'mp3';
      const contentType = this.selectedFile.type || 'audio/mpeg';
      const folder = 'tracks'
      const presign = await firstValueFrom(this.contentService.getPresignedUrl(extension, contentType, folder));
      const uploadResponse = await fetch(presign.uploadUrl, {
        method: 'PUT',
        body: this.selectedFile,
        headers: {
          'Content-Type': contentType,
        },
      });

      if (!uploadResponse.ok) {
        throw new Error('S3 upload failed');
      }

      await firstValueFrom(
        this.contentService.completeUpload({
          title: this.title.trim(),                 // naziv
          s3Key: presign.s3Key,
          artistIds: this.selectedArtistIds,        // 1+ artista
          genreIds,                                 // žanrovi
          albumId: this.albumId.trim() || undefined,// optional single/album
          imageUrl: this.imageUrl.trim() || undefined,

          filename: this.selectedFile.name,         // naziv datoteke
          fileType: contentType,                    // tip
          fileSize: this.selectedFile.size,         // veličina
          fileCreatedAt: undefined,                 // browser usually can’t reliably give true creation time
          fileLastModified: new Date(this.selectedFile.lastModified).toISOString(), // poslednja izmena
        })
      );


      alert('Upload successful');

      this.title = '';
      this.genreIdsRaw = '';
      this.albumId = '';
      this.imageUrl = '';
      this.selectedArtistIds = [];
      this.selectedFile = undefined;
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    } finally {
      this.uploading = false;
    }
  }
}
