import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../environments/environment'; // tvoj URL od API Gateway-a

@Injectable({ providedIn: 'root' })
export class ArtistService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  createArtist(artistData: { name: string, biography: string, genres: string[] }) {
    return this.http.post(`${this.apiUrl}/admin/artists`, artistData);
  }

  getArtists() {
    return this.http.get<{ items: { artistId: string; name: string; imageUrl?: string }[] }>(
      `${this.apiUrl}/artists`
    );
  }

}
