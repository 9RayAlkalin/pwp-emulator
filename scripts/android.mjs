import { readFile, writeFile } from 'node:fs/promises';

// The CI APK uses release code and Gradle's test key; never load a production key here.
const gradle = new URL('../src-tauri/gen/android/app/build.gradle.kts', import.meta.url);
const source = await readFile(gradle, 'utf8');
const release = '        getByName("release") {';
const testSigning = '            signingConfig = signingConfigs.getByName("debug")';
if (!source.includes(release)) throw new Error('Tauri Android release build type not found. Check the generated Gradle template.');
if (!source.includes(testSigning)) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(gradle, source.replace(release, `${release}${newline}${testSigning}`));
}
