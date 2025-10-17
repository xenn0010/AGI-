import axios from 'axios';
import fs from 'fs';

console.log('🚌 Testing Bus CAPTCHA with your screenshot\n');

// Load the screenshot
const imageBuffer = fs.readFileSync('../captcha.png');
const base64Image = 'data:image/png;base64,' + imageBuffer.toString('base64');

console.log('📸 Screenshot loaded, sending to model...\n');

try {
  const response = await axios.post(
    'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
    {
      screenshot: base64Image,
      type: 'grid'
    },
    { timeout: 60000 }
  );

  console.log('✅ Model Response:');
  console.log(JSON.stringify(response.data, null, 2));

  if (response.data.success) {
    console.log('\n' + '='.repeat(60));
    console.log('🎯 CAPTCHA SOLUTION:');
    console.log('   Task: "Select all squares with buses"');
    console.log('   Model detected buses in cells:', response.data.parsed_value);
    console.log('   Raw model output:', response.data.raw);
    console.log('='.repeat(60));

    // The grid is 4x4 (16 cells), numbered 0-15
    // Top row: 0,1,2,3
    // 2nd row: 4,5,6,7
    // 3rd row: 8,9,10,11
    // Bottom: 12,13,14,15

    console.log('\n📍 Grid mapping (if using 0-15):');
    console.log('   Top:    [0][1][2][3]');
    console.log('   2nd:    [4][5][6][7]');
    console.log('   3rd:    [8][9][10][11]');
    console.log('   Bottom: [12][13][14][15]');
  }
} catch (error) {
  console.log('❌ Error:', error.response?.data || error.message);
}
