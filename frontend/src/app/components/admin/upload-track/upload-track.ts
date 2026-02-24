import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ContentService } from '../../../services/content.service';
import { firstValueFrom } from 'rxjs';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-upload-track',
  imports: [CommonModule, FormsModule],
  standalone: true,
  templateUrl: './upload-track.html',
  styleUrl: './upload-track.css',
})
export class UploadTrack {
  selectedFile?: File;
  title = '';
  uploading = false;

  constructor(private contentService: ContentService) {}

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFile = input.files[0];
    }
  }

  async upload() {
    if (!this.selectedFile || !this.title) {
      alert('Missing title or file');
      return;
    }

    try {
      this.uploading = true;

      //presigned URL
      const presign = await firstValueFrom(
        this.contentService.getPresignedUrl()
      );

      // upload file direktno u S3
      const uploadResponse = await fetch(presign.uploadUrl, {
        method: 'PUT',
        body: this.selectedFile,
        headers: {
          'Content-Type': this.selectedFile.type || 'audio/mpeg',
        },
      });

      if (!uploadResponse.ok) {
        throw new Error('S3 upload failed');
      }

      //metadata u DynamoDB
      await firstValueFrom(
        this.contentService.completeUpload({
          title: this.title,
          s3Key: presign.s3Key,
          artistIds: ['demo-artist'], //nek neko promeni ovo kasnije
        })
      );

      alert('Upload successful');
      this.title = '';
      this.selectedFile = undefined;
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    } finally {
      this.uploading = false;
    }
  }
}
