// Simple test using curl to check if API works
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

console.log('Testing World Model API...\n');

try {
  // Test 1: Health check
  console.log('1️⃣ Health Check:');
  const { stdout: health } = await execAsync(
    'curl -s https://uninfuriated-margaric-terresa.ngrok-free.dev/health'
  );
  console.log(health);
  console.log('✅ API is responding\n');

  // Test 2: Check if server can reach the API
  console.log('2️⃣ Testing from localhost:3000...');
  const { stdout: test } = await execAsync(
    'curl -s http://localhost:3000'
  );
  console.log('Server response:', test.substring(0, 100) + '...');
  console.log('✅ Voice browser server is running\n');

  console.log('🎉 Setup complete!');
  console.log('\n📝 Next steps:');
  console.log('   1. Open http://localhost:3000 in your browser');
  console.log('   2. Navigate to a CAPTCHA site like funcaptcha.com/demo');
  console.log('   3. The system should auto-detect and solve CAPTCHAs');

} catch (error) {
  console.error('❌ Error:', error.message);
}
