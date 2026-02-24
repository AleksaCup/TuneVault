import {Component, OnInit} from '@angular/core';
import {AuthService} from '../../../auth/auth.service';
import {Track} from '../../../models';

@Component({
  selector: 'app-single-track',
  imports: [],
  templateUrl: './single-track.html',
  styleUrl: './single-track.css',
})
export class SingleTrack implements OnInit {
  track!: Track;

  constructor(private authService: AuthService) {}

  ngOnInit() {
    // učitaj podatke o albumu...
  }
}
