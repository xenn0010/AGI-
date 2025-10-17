import axios from 'axios';
import { createCanvas } from 'canvas';

// Create a fake rotation CAPTCHA
const canvas = createCanvas(300, 300);
const ctx = canvas.getContext('2d');

// White background
ctx.fillStyle = 'white';
ctx.fillRect(0, 0, 300, 300);

// Draw arrow pointing up
ctx.fillStyle = 'blue';
ctx.beginPath();
ctx.moveTo(150, 50);
ctx.lineTo(200, 150);
ctx.lineTo(165, 150);
ctx.lineTo(165, 250);
ctx.lineTo(135, 250);
ctx.lineTo(135, 150);
ctx.lineTo(100, 150);
ctx.closePath();
ctx.fill();

// Rotate it 90 degrees (so correct answer should be 270)
ctx.translate(150, 150);
ctx.rotate(Math.PI / 2);
ctx.translate(-150, -150);

// Get base64
const screenshot = canvas.toDataURL('image/png');

console.log('Testing CAPTCHA solver...\n');

try {
  const response = await axios.post(
    'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
    {
      screenshot: screenshot,
      type: 'rotation'
    }
  );

  console.log('✅ API Response:');
  console.log(JSON.stringify(response.data, null, 2));

  if (response.data.success) {
    console.log(`\n🎯 Detected angle: ${response.data.parsed_value?.angle}°`);
    console.log('Expected: ~270° (arrow rotated 90° clockwise)');
  }
} catch (error) {
  console.error('❌ Error:', error.response?.data || error.message);
}
