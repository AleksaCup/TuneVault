import { Routes } from '@angular/router';
import { Home } from './components/home/home';
import { Login } from './components/login/login';
import { authGuard } from './auth/auth.guard';
import { loginGuard } from './auth/login.guard';
import { UploadTrack } from './components/upload-track/upload-track';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },

  { path: 'login', component: Login, canActivate: [loginGuard] },

  { path: 'home', component: Home, canActivate: [authGuard] },
  { path: 'upload-track', component: UploadTrack, canActivate: [authGuard] },
  { path: '**', redirectTo: 'login' },
];