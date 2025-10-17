import axios from 'axios';
import fs from 'fs';

console.log('🚌 Testing Bus CAPTCHA with custom prompt\n');

const imageBuffer = fs.readFileSync('../captcha.png');
const base64Image = imageBuffer.toString('base64');

console.log('📸 Sending to model with custom prompt...\n');

try {
  // Use the /predict endpoint with a custom prompt about buses
  const response = await axios.post(
    'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
    {
      screenshot: `data:image/png;base64,${base64Image}`,
      type: 'grid',
      prompt: 'This is a reCAPTCHA grid with 4x4 cells (16 total). The task is "Select all squares with buses". Look at the image carefully and identify which grid cells contain buses. Return the cell indices as a JSON array. Cell numbering: top-left is 0, top-right is 3, bottom-left is 12, bottom-right is 15. Format: {"indices": [1, 5, 9]}'
    },
    { timeout: 60000 }
  );

  console.log('✅ Full Response:');
  console.log(JSON.stringify(response.data, null, 2));

  console.log('\n' + '='.repeat(60));
  console.log('🎯 CAPTCHA SOLUTION FOR BUSES:');
  console.log('='.repeat(60));

  if (response.data.parsed_value?.indices) {
    const cells = response.data.parsed_value.indices;
    console.log(`\n✓ Model detected buses in cells: ${cells.join(', ')}`);

    console.log('\n📍 Visual grid (4x4):');
    for (let row = 0; row < 4; row++) {
      let rowStr = '   ';
      for (let col = 0; col < 4; col++) {
        const cellNum = row * 4 + col;
        const hasBus = cells.includes(cellNum);
        rowStr += hasBus ? `[🚌${cellNum}]` : `[  ${cellNum}]`;
      }
      console.log(rowStr);
    }
  }

  console.log('\n📝 Raw model reasoning:');
  console.log(response.data.raw);

} catch (error) {
  console.log('❌ Error:', error.response?.data || error.message);
}
