import axios from 'axios';
import fs from 'fs';

// This is a reCAPTCHA grid challenge: "Select all squares with buses"
// Looking at the image, I can see a school bus in cells: 5, 6, 9 (middle row and center-bottom)

console.log('🧪 Testing Grid CAPTCHA - "Select all squares with buses"\n');

// You need to provide the screenshot as base64
// For now, let me show you how to test with a description

async function testGridCAPTCHA(screenshotBase64) {
  try {
    const response = await axios.post(
      'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
      {
        screenshot: screenshotBase64,
        type: 'grid'
      },
      { timeout: 30000 }
    );

    console.log('✅ Model Response:');
    console.log(JSON.stringify(response.data, null, 2));

    if (response.data.success) {
      console.log('\n🎯 Model identified grid cells:');
      console.log('   Raw output:', response.data.raw);
      console.log('   Parsed:', response.data.parsed_value);
    }

    return response.data;
  } catch (error) {
    console.log('❌ Error:', error.response?.data || error.message);
    return null;
  }
}

console.log('⚠️  To test with your screenshot:');
console.log('   1. Save the screenshot to a file');
console.log('   2. Convert it to base64');
console.log('   3. Pass it to this function\n');

console.log('Example code:');
console.log(`
const fs = require('fs');
const imageBuffer = fs.readFileSync('captcha.png');
const base64Image = 'data:image/png;base64,' + imageBuffer.toString('base64');
testGridCAPTCHA(base64Image);
`);

// Test with a minimal image to show format
const minimalPNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
console.log('\nTesting with minimal image (will fail but shows format)...\n');
testGridCAPTCHA(minimalPNG);
