# 8BitDo Ultimate 2C Controller Lab

A lightweight local web app for checking controller sticks, triggers, face buttons, bumpers, and the D-pad. The Python server uses only the standard library. Controller input is read by your browser through the Gamepad API; it is not sent to a remote service.

## Run (Windows PowerShell)

1. Create the virtual environment: `python -m venv .venv`
2. Activate it: `.\.venv\Scripts\Activate.ps1`
3. Connect the controller to your PC (USB or wireless receiver).
4. Run `python server.py`.
5. Open `http://127.0.0.1:8765` in a current version of Chrome or Edge.
6. Click **Connect controller**, then press a controller button if it is not detected.

Use the **Sticks**, **Triggers**, and **Buttons** tabs to test each input. A browser may need a button press before it exposes a newly connected gamepad. The tester relies on the browser's standard gamepad mapping; axis and button mappings can vary by controller mode and browser.

The 8BitDo Ultimate 2C Wireless (USB ID `2dc8:301b`) uses raw axes 2 and 5 for the right stick. For other non-standard mappings, click **Calibrate** beside the right-stick graph and rotate only the right stick through its range for four seconds. The detected axes are saved in that browser for the selected controller. You can also choose X and Y axes manually.

The app has no third-party Python dependencies.

## Server options

`python server.py --host 127.0.0.1 --port 8765`

The server exposes `/api/health` for a simple health check.
