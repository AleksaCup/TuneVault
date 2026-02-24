import {Component, OnInit} from '@angular/core';
import {Artist} from '../../../models';
import {AuthService} from '../../../auth/auth.service';

@Component({
  selector: 'app-single-artist',
  imports: [],
  templateUrl: './single-artist.html',
  styleUrl: './single-artist.css',
})
export class SingleArtist implements OnInit {

  artist!: Artist;

  constructor(private authService: AuthService) {}

  ngOnInit() {
    // load
  }
}
