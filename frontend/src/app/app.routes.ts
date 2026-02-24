import { Routes } from '@angular/router';
import { Home } from './components/home/home';
import { Login } from './components/login/login';
import { authGuard } from './auth/auth.guard';
import { UploadTrack } from './components/admin/upload-track/upload-track';
import {AdminHomeDashboard} from './components/admin/admin-home-dashboard/admin-home-dashboard';
import {SingleTrack} from './components/admin/single-track/single-track';
import {SingleArtist} from './components/admin/single-artist/single-artist';
import {SingleAlbum} from './components/admin/single-album/single-album';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'login', component: Login },
  { path: 'upload-track', component: UploadTrack, canActivate: [authGuard] },
  { path: 'admin-home-dashboard', component:AdminHomeDashboard, canActivate: [authGuard] },
  { path: 'single-track/:id', component: SingleTrack, canActivate: [authGuard] },
  { path: 'single-artist/:id', component: SingleArtist, canActivate: [authGuard] },
  { path: 'single-album/:id', component: SingleAlbum, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
