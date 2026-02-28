import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../environments/environment';
import {Artist} from '../models';
import {Observable} from 'rxjs'; // tvoj URL od API Gateway-a

export interface UpdateArtistDTO {
  name: string;
  biography: string;
  genres: string[];
  imageUrl: string;
}

@Injectable({ providedIn: 'root' })
export class ArtistService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  createArtist(artistData: { name: string, biography: string, genres: string[] }) {
    return this.http.post(`${this.apiUrl}/admin/artists`, artistData);
  }

  getArtist(id: string) {
    return this.http.get<Artist>(`${this.apiUrl}/artists/${id}`);
  }

  getArtists() {
    return this.http.get<{ items: { artistId: string; name: string; imageUrl?: string }[] }>(
      `${this.apiUrl}/artists`
    );
  }

  deleteArtist(artistId: string) {
    return this.http.delete(`${this.apiUrl}/admin/artists/${artistId}`);
  }

  updateArtist(artistId: string, artistData: UpdateArtistDTO) {
    return this.http.put<Artist>(`${this.apiUrl}/admin/artists/${artistId}`, artistData);
  }

  toggleSubscription(contentId: string, type: string) : Observable<any>{
    return this.http.post(`${this.apiUrl}/subscriptions`, {
      contentId: contentId,
      type: type.toUpperCase()
    });
  }
}
