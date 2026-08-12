const fs = require("node:fs");
const path = require("node:path");

const { generateSupabaseConfig } = require("./generate-supabase-config.cjs");

const BUILD_DIRECTORY_NAME = "dist";
const STATIC_SOURCE_FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "supabase-config.js",
];

// 프로덕션 정적 파일에 절대로 포함되면 안 되는 고위험 비밀 값 패턴입니다.
const FORBIDDEN_SECRET_PATTERNS = [
  { name: "Supabase secret key", pattern: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { name: "Postgres connection URI", pattern: /postgres(?:ql)?:\/\/[^\s"']+/i },
  { name: "private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "JWT-like token", pattern: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

/**
 * 빌드 폴더가 프로젝트 루트 바로 아래의 dist인지 확인합니다.
 * 잘못 계산된 넓은 경로를 재귀 삭제하지 않도록 삭제 직전에 다시 검사합니다.
 * @param {string} projectRoot 프로젝트 루트의 절대 경로
 * @param {string} buildDirectory 빌드 폴더의 절대 경로
 */
function assertSafeBuildDirectory(projectRoot, buildDirectory) {
  const expectedDirectory = path.resolve(projectRoot, BUILD_DIRECTORY_NAME);
  const resolvedDirectory = path.resolve(buildDirectory);

  if (resolvedDirectory !== expectedDirectory || path.dirname(resolvedDirectory) !== projectRoot) {
    throw new Error("안전하지 않은 빌드 폴더 경로가 감지되었습니다.");
  }
}

/**
 * 이전 빌드 폴더를 안전하게 비우고 새 폴더를 만듭니다.
 * 심볼릭 링크라면 외부 파일을 지울 수 있으므로 즉시 중단합니다.
 * @param {string} projectRoot 프로젝트 루트의 절대 경로
 * @param {string} buildDirectory 빌드 폴더의 절대 경로
 */
function prepareBuildDirectory(projectRoot, buildDirectory) {
  assertSafeBuildDirectory(projectRoot, buildDirectory);

  if (fs.existsSync(buildDirectory)) {
    const currentBuildDirectory = fs.lstatSync(buildDirectory);

    if (currentBuildDirectory.isSymbolicLink() || !currentBuildDirectory.isDirectory()) {
      throw new Error("dist 경로가 일반 폴더가 아니므로 빌드를 중단합니다.");
    }

    fs.rmSync(buildDirectory, { recursive: true, force: false });
  }

  fs.mkdirSync(buildDirectory, { recursive: false });
}

/**
 * 생성된 파일이 모두 존재하고 비어 있지 않은지, 비밀 값이 섞이지 않았는지 확인합니다.
 * @param {string} buildDirectory 빌드 폴더의 절대 경로
 */
function verifyBuildOutput(buildDirectory) {
  for (const fileName of STATIC_SOURCE_FILES) {
    const outputPath = path.join(buildDirectory, fileName);

    if (!fs.existsSync(outputPath) || !fs.statSync(outputPath).isFile()) {
      throw new Error(`프로덕션 산출물 누락: ${fileName}`);
    }

    const source = fs.readFileSync(outputPath, "utf8");

    if (!source.trim()) {
      throw new Error(`프로덕션 산출물이 비어 있습니다: ${fileName}`);
    }

    for (const forbiddenSecret of FORBIDDEN_SECRET_PATTERNS) {
      if (forbiddenSecret.pattern.test(source)) {
        throw new Error(`프로덕션 산출물에서 금지된 값 감지: ${forbiddenSecret.name}`);
      }
    }
  }

  const indexSource = fs.readFileSync(path.join(buildDirectory, "index.html"), "utf8");
  const configPosition = indexSource.indexOf('src="./supabase-config.js"');
  const appPosition = indexSource.indexOf('src="./app.js"');

  if (configPosition < 0 || appPosition < 0 || configPosition > appPosition) {
    throw new Error("index.html의 Supabase 설정 또는 앱 스크립트 로드 순서가 올바르지 않습니다.");
  }
}

/**
 * Render 정적 사이트가 게시할 dist 폴더를 생성합니다.
 * @param {NodeJS.ProcessEnv} environment 빌드 환경변수
 * @param {string} projectRoot 프로젝트 루트의 절대 경로
 * @returns {string} 완성된 빌드 폴더 경로
 */
function buildStaticSite(environment, projectRoot) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const buildDirectory = path.join(resolvedProjectRoot, BUILD_DIRECTORY_NAME);

  // 배포 환경변수를 검증한 뒤 브라우저용 공개 설정 파일을 생성합니다.
  generateSupabaseConfig(environment, resolvedProjectRoot);
  prepareBuildDirectory(resolvedProjectRoot, buildDirectory);

  for (const fileName of STATIC_SOURCE_FILES) {
    const sourcePath = path.join(resolvedProjectRoot, fileName);
    const outputPath = path.join(buildDirectory, fileName);

    if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
      throw new Error(`빌드 원본 파일 누락: ${fileName}`);
    }

    fs.copyFileSync(sourcePath, outputPath);
  }

  verifyBuildOutput(buildDirectory);
  return buildDirectory;
}

if (require.main === module) {
  try {
    const projectRoot = path.resolve(__dirname, "..");
    const buildDirectory = buildStaticSite(process.env, projectRoot);
    console.log(`프로덕션 빌드가 완료되었습니다: ${path.basename(buildDirectory)}`);
  } catch (error) {
    console.error(`프로덕션 빌드 실패: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  BUILD_DIRECTORY_NAME,
  STATIC_SOURCE_FILES,
  assertSafeBuildDirectory,
  buildStaticSite,
  prepareBuildDirectory,
  verifyBuildOutput,
};
