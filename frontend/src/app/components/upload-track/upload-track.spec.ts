import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UploadTrack } from './upload-track';

describe('UploadTrack', () => {
  let component: UploadTrack;
  let fixture: ComponentFixture<UploadTrack>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UploadTrack]
    })
    .compileComponents();

    fixture = TestBed.createComponent(UploadTrack);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
