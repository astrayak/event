# Test notes and known limits

## What was tested on this machine

`npm test` starts a real HTTP + Socket.IO server on a random port. All 16
checks passed:

1. Palette matching: pure red maps to `H00`, dark colour is rejected, white
   maps to `W`, palette has 18 codes.
2. Session creation with a valid 5-character join code.
3. `/api/config` returns the palette; `/api/sessions/:id/qr` returns a PNG.
4. A real Socket.IO client joins with the code and gets its device id.
5. The operator socket receives the device in the session snapshot.
6. Identification start sends a palette colour to the phone.
7. A camera detection maps to the identified device and sets its position.
8. A low-confidence detection is ignored.
9. The image grid is stored and a cell colour is assigned.
10. A grid with the wrong cell count is rejected.
11. Logo mode sends the assigned cell colour to the phone.
12. A 20 Hz flicker request is clamped to 3 Hz / 60% brightness with a warning.
13. Emergency stop sends black to the phone.
14. Logo mode without an image returns 400.
15. An unknown join code is refused.
16. A device disconnect is reported to the operator.

`python -m py_compile computer-vision/*.py` passes.

## What was not tested

- Real phones on a real Wi-Fi network. The test client runs on this machine.
- The camera pipeline. No camera was available and OpenCV was not installed.
  Detection thresholds (`MIN_BRIGHTNESS`, area ratios) are untuned guesses.
- The dashboard in a browser. The new layout was clicked through (login,
  seats, lights, countdown, faces, image upload) but not on a real phone or
  a projector.
- Face capture on a real phone camera. The stage was checked with a real JPEG
  sent from a socket client, not with a phone camera.
- Mapping accuracy and confidence calibration.
- CPU and RAM use with 10-20 phones.

## Test plan for the first real event

1. Start with 3 phones in a dim room. Confirm the join and the colour change.
2. Run identification. Check that colours are easy to tell apart on camera.
3. Calibrate with the four corners. Compare the map with the real seats.
4. Add phones to 10, then 20. Watch for colour collisions in the device list.
5. Simulate a lost phone: lock the screen and confirm the device shows
   `offline` and returns after unlock.
6. Check effects in a dark room. Keep the emergency stop in reach.
7. Watch CPU with Task Manager while the camera module runs.

## Checks for seats, lights and launch

17. The dashboard and the admin API reject a guest; the login page is served.
18. A wrong password returns 401.
19. A phone gets seat 0 and the capacity in the join answer.
20. The operator sees the seat map; a guest socket gets no session state.
21. The seat count can be changed, and 0 is refused.
22. A room with one seat refuses the second phone with "kursi" in the message.
23. Lights from off send `launch:countdown` with "angkat layar" and then the
    colour.
24. Changing colour while the lights are on has no countdown.
25. A face photo reaches the operator socket and `GET /faces`.
26. A payload that is not an image is dropped.

## Known risks

- Bright stage light, phone glare and dark clothing change the measured
  colour. Raise the confidence threshold in `mappingService.js`
  (`MIN_CAMERA_CONFIDENCE`) if false matches appear.
- Camera distance and lens angle change the size of a phone on screen. Small
  phones at the back may be below `MIN_AREA_RATIO` in `detection.py`.
- Two phones with the same palette colour cannot be told apart by colour.
- A flat-floor calibration adds error for rows far from the camera plane.
