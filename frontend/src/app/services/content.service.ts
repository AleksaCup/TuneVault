import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ContentService {
  private baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getPresignedUrl() {
  return this.http.post<{
    uploadUrl: string;
    s3Key: string;
  }>(`${environment.apiUrl}/content/presign`, {});
}

  completeUpload(payload: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/content/complete`, payload);
  }
}
