import {Component, OnInit} from '@angular/core';
import {AuthService} from '../../../auth/auth.service';
import {Album} from '../../../models';

@Component({
  selector: 'app-single-album',
  imports: [],
  templateUrl: './single-album.html',
  styleUrl: './single-album.css',
})
export class SingleAlbum implements OnInit {

  album!: Album;

  albumTracks: string[] = [];

  constructor(private authService: AuthService) {}

  ngOnInit() {
    // load
  }

  onEdit() {

  }

  onDelete() {

  }

  getArtistNames(artistIds: string[]) {
    return "";
  }
}
