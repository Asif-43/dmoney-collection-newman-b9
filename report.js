const newman = require('newman');
const path = require('path');
const fs = require('fs');

// Default collection URL (can be overridden with --collection)
// IMPORTANT: Do NOT commit secrets. Use `--collection` CLI arg or an environment variable instead.
const DEFAULT_COLLECTION = 'https://api.postman.com/collections/50310432-b34cb263-65ab-4566-8379-1c2900a3839c';

function getArg(name) {
  const idx = process.argv.indexOf(name);
  return idx > -1 && process.argv.length > idx + 1 ? process.argv[idx + 1] : null;
}

const collection = getArg('--collection') || DEFAULT_COLLECTION;
const envFile = getArg('--env');
const baseUrl = getArg('--baseUrl') || process.env.BASE_URL;

// Timestamp used for unique report names
const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);

// Prepare reports directory, handling the case where a file named 'reports' already exists
let reportsDir = path.join(__dirname, 'reports');
try {
  if (fs.existsSync(reportsDir)) {
    const stat = fs.statSync(reportsDir);
    if (stat.isFile()) {
      const backup = reportsDir + `.bak-${timestamp}`;
      fs.renameSync(reportsDir, backup);
      console.warn(`Renamed existing file 'reports' -> '${path.basename(backup)}' to make room for report directory.`);
      fs.mkdirSync(reportsDir, { recursive: true });
    }
    // if it's already a directory, leave it
  } else {
    fs.mkdirSync(reportsDir, { recursive: true });
  }
} catch (e) {
  console.error('Failed to prepare reports directory:', e);
  process.exit(1);
}

const reportName = `report-${timestamp}`;

// Build Newman run options
const runOptions = {
  collection: collection,
  reporters: ['cli', 'htmlextra'],
  reporter: {
    htmlextra: {
      export: path.join(reportsDir, `${reportName}.html`),
      browserTitle: 'dMoney API Test Report',
      title: 'dMoney API Test Report',
      showDetails: true,
      showTimestamps: true,
      showEnvironment: true,
      logs: path.join(reportsDir, `${reportName}-logs.txt`)
    }
  }
};

if (envFile) {
  const envPath = path.isAbsolute(envFile) ? envFile : path.join(process.cwd(), envFile);
  if (!fs.existsSync(envPath)) {
    console.error(`Environment file not found: ${envPath}`);
    process.exit(1);
  }
  runOptions.environment = envPath;
} else if (baseUrl) {
  // Create an in-memory environment object with baseUrl variable
  runOptions.environment = {
    name: 'temp-env',
    values: [
      { key: 'baseUrl', value: baseUrl, enabled: true }
    ]
  };
}

// Execute Newman
newman.run(runOptions, function (err, summary) {
  if (err) {
    console.error('Collection run error:', err);
    process.exit(1);
  }

  console.log('\n=== Test Execution Summary ===');
  try {
    console.log(`Iterations: ${summary.stats.iterations.total}`);
    console.log(`Requests: ${summary.stats.requests.total}`);
    console.log(`Assertions: ${summary.stats.assertions.total}`);
    console.log(`Failures: ${summary.stats.assertions.failed}`);
    console.log(`Skipped: ${summary.stats.requests.skipped}`);
    if (summary.run && summary.run.timings) {
      const duration = summary.run.timings.completed - summary.run.timings.started;
      console.log(`Duration: ${duration}ms`);
    }
  } catch (e) {
    // summary may be incomplete when requests fail early
  }

  const reportPath = path.join(reportsDir, `${reportName}.html`);
  console.log(`\n✅ Report generated (if reporter produced output): ${reportPath}`);

  if (summary && summary.run && summary.run.failures && summary.run.failures.length > 0) {
    console.log(`\n❌ Test failures detected:`);
    summary.run.failures.forEach((failure, index) => {
      console.log(`  ${index + 1}. ${failure.error && failure.error.message ? failure.error.message : JSON.stringify(failure)}`);
    });
    process.exit(1);
  } else {
    console.log('\n✅ Run finished.');
    process.exit(0);
  }
});
