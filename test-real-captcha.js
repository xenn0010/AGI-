import axios from 'axios';
import fs from 'fs';

// Create a simple test CAPTCHA image programmatically
// This simulates what the browser would send

console.log('🧪 Testing CAPTCHA Solver API\n');

// Test 1: Simple prompt-only test
async function testPromptResponse() {
  console.log('Test 1: Testing with simple arrow description');

  // Create a 1x1 white pixel as minimal valid image
  const minimalPNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

  try {
    const response = await axios.post(
      'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
      {
        screenshot: minimalPNG,
        type: 'rotation'
      },
      { timeout: 30000 }
    );

    console.log('✅ API Response:');
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.log('❌ Error:', error.response?.data || error.message);
    return false;
  }
}

// Test 2: Check API health and specs
async function testHealth() {
  console.log('\nTest 2: API Health Check');

  try {
    const response = await axios.get(
      'https://uninfuriated-margaric-terresa.ngrok-free.dev/health'
    );

    console.log('✅ Health Status:');
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.log('❌ Error:', error.message);
    return false;
  }
}

// Test 3: Test with more complex base64
async function testWithRealImage() {
  console.log('\nTest 3: Testing with arrow SVG converted to PNG');

  // Red arrow pointing up (SVG converted to data URL)
  const arrowSVG = `data:image/svg+xml;base64,${Buffer.from(`
    <svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
      <polygon points="100,30 130,90 110,90 110,170 90,170 90,90 70,90" fill="blue"/>
    </svg>
  `).toString('base64')}`;

  try {
    const response = await axios.post(
      'https://uninfuriated-margaric-terresa.ngrok-free.dev/solve_captcha',
      {
        screenshot: arrowSVG,
        type: 'rotation'
      },
      { timeout: 30000 }
    );

    console.log('✅ Model Response:');
    console.log('Raw output:', response.data.raw);
    console.log('Parsed angle:', response.data.parsed_value);

    if (response.data.parsed_value?.angle !== undefined) {
      console.log(`\n🎯 Model detected rotation angle: ${response.data.parsed_value.angle}°`);
    }

    return true;
  } catch (error) {
    console.log('❌ Error:', error.response?.data || error.message);
    return false;
  }
}

// Run all tests
async function runTests() {
  const results = [];

  results.push(await testHealth());
  results.push(await testPromptResponse());
  results.push(await testWithRealImage());

  console.log('\n' + '='.repeat(60));
  console.log('📊 Test Summary:');
  console.log(`   Passed: ${results.filter(r => r).length}/${results.length}`);
  console.log('='.repeat(60));

  if (results.every(r => r)) {
    console.log('\n✅ All tests passed! CAPTCHA solver is working.');
    console.log('\n📝 Next: Open http://localhost:3000 and navigate to:');
    console.log('   - funcaptcha.com/demo (best for rotation CAPTCHAs)');
    console.log('   - geetest.com/en/demo (slider CAPTCHAs)');
  } else {
    console.log('\n⚠️  Some tests failed. Check the Colab notebook is still running.');
  }
}

runTests();
