import { Routes } from '@angular/router';
import { Home } from './components/home/home';
import { Login } from './components/login/login';
import { authGuard } from './auth/auth.guard';
import { UploadTrack } from './components/upload-track/upload-track';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'login', component: Login },
  { path: 'upload-track', component: UploadTrack, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
