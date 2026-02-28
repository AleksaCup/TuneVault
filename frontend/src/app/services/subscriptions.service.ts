import {Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {HttpClient} from '@angular/common/http';
import {environment} from '../../environments/environment';


@Injectable({ providedIn: 'root' })
export class SubscriptionService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  toggleSubscription(contentId: string, type: string) : Observable<any>{
    return this.http.post(`${this.apiUrl}/subscriptions`, {
      contentId: contentId,
      type: type.toUpperCase()
    });
  }

  getUsersSubscriptions(): Observable<any> {
    return this.http.get(`${this.apiUrl}/subscriptions`);
  }
}
