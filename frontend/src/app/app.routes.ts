import { Routes } from '@angular/router';
import { Home } from './components/home/home';
import { Login } from './components/login/login';
import { authGuard } from './auth/auth.guard';
import { UploadTrack } from './components/admin/upload-track/upload-track';
import {AdminHomeDashboard} from './components/admin/admin-home-dashboard/admin-home-dashboard';
import { UserHomeDashboard } from './components/user/user-home-dashboard/user-home-dashboard';
import {SingleTrack} from './components/admin/single-track/single-track';
import {SingleArtist} from './components/admin/single-artist/single-artist';
import {SingleAlbum} from './components/admin/single-album/single-album';
import { Discover } from './components/discover/discover';
import { adminGuard } from './auth/admin.guard';
import { Register } from './components/register/register';
import { RegisterConfirm } from './components/register-confirm/register-confirm';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'home', component: Home },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  { path: 'register/confirm', component: RegisterConfirm },
  { path: 'upload-track', component: UploadTrack, canActivate: [adminGuard] },
  { path: 'admin-home-dashboard', component: AdminHomeDashboard, canActivate: [adminGuard] },
  { path: 'user-home-dashboard', component: UserHomeDashboard, canActivate: [authGuard] },
  { path: 'single-track/:id', component: SingleTrack, canActivate: [authGuard] },
  { path: 'single-artist/:id', component: SingleArtist, canActivate: [authGuard] },
  { path: 'single-album/:id', component: SingleAlbum, canActivate: [authGuard] },
  { path: 'discover', component: Discover, canActivate: [authGuard] },
  { path: '**', redirectTo: 'home' },
];
