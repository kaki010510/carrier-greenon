const fs = require("node:fs");
const path = require("node:path");

const REQUIRED_ENVIRONMENT_VARIABLES = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
];

/**
 * 환경변수 문자열의 앞뒤 공백을 제거합니다.
 * 값 자체가 로그에 노출되지 않도록 오류 메시지에는 변수 이름만 사용합니다.
 * @param {NodeJS.ProcessEnv} environment Node.js 환경변수 객체
 * @param {string} name 읽을 환경변수 이름
 * @returns {string} 정리된 환경변수 값
 */
function readRequiredEnvironmentVariable(environment, name) {
  const value = String(environment[name] || "").trim();

  if (!value) {
    throw new Error(`필수 환경변수 ${name} 값이 없습니다.`);
  }

  return value;
}

/**
 * 브라우저에 전달해도 되는 Supabase 공개 설정만 허용합니다.
 * service_role·secret key처럼 권한을 우회할 수 있는 값은 파일 생성을 중단합니다.
 * @param {NodeJS.ProcessEnv} environment Node.js 환경변수 객체
 * @returns {{url: string, publishableKey: string}} 검증된 공개 설정
 */
function validatePublicSupabaseConfig(environment) {
  const url = readRequiredEnvironmentVariable(environment, "SUPABASE_URL");
  const publishableKey = readRequiredEnvironmentVariable(environment, "SUPABASE_PUBLISHABLE_KEY");
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("SUPABASE_URL은 올바른 HTTPS URL이어야 합니다.");
  }

  const isHostedSupabaseUrl = parsedUrl.protocol === "https:"
    && /^[a-z0-9]+\.supabase\.co$/i.test(parsedUrl.hostname)
    && parsedUrl.pathname === "/"
    && !parsedUrl.search
    && !parsedUrl.hash;

  if (!isHostedSupabaseUrl) {
    throw new Error("SUPABASE_URL은 https://<project-ref>.supabase.co 형식이어야 합니다.");
  }

  if (!publishableKey.startsWith("sb_publishable_")) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY에는 sb_publishable_ 형식의 공개 키만 사용할 수 있습니다.");
  }

  if (/service[_-]?role|sb_secret_/i.test(publishableKey)) {
    throw new Error("브라우저 설정에는 service_role 또는 secret key를 사용할 수 없습니다.");
  }

  return { url, publishableKey };
}

/**
 * 검증된 공개 설정을 브라우저 전역 객체로 변환합니다.
 * JSON.stringify를 사용해 따옴표나 줄바꿈이 JavaScript 코드로 실행되는 것을 방지합니다.
 * @param {{url: string, publishableKey: string}} config 공개 Supabase 설정
 * @returns {string} 생성할 supabase-config.js 내용
 */
function createBrowserConfigSource(config) {
  return [
    "// 이 파일은 환경변수에서 자동 생성됩니다. 직접 수정하거나 Git에 추가하지 마세요.",
    "// 브라우저에는 Supabase URL과 publishable key만 전달됩니다.",
    "window.GREENON_SUPABASE_CONFIG = Object.freeze({",
    `  url: ${JSON.stringify(config.url)},`,
    `  publishableKey: ${JSON.stringify(config.publishableKey)},`,
    "});",
    "",
  ].join("\n");
}

/**
 * 완성된 설정을 임시 파일에 먼저 쓴 뒤 이름을 바꿔 불완전한 파일이 남지 않게 합니다.
 * @param {NodeJS.ProcessEnv} environment Node.js 환경변수 객체
 * @param {string} projectRoot 프로젝트 루트 절대 경로
 * @returns {string} 생성된 설정 파일 경로
 */
function generateSupabaseConfig(environment, projectRoot) {
  const config = validatePublicSupabaseConfig(environment);
  const outputPath = path.join(projectRoot, "supabase-config.js");
  const temporaryPath = `${outputPath}.tmp`;

  fs.writeFileSync(temporaryPath, createBrowserConfigSource(config), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporaryPath, outputPath);
  return outputPath;
}

if (require.main === module) {
  try {
    const projectRoot = path.resolve(__dirname, "..");
    generateSupabaseConfig(process.env, projectRoot);
    console.log("Supabase 브라우저 공개 설정 파일을 생성했습니다.");
  } catch (error) {
    console.error(`설정 생성 실패: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  REQUIRED_ENVIRONMENT_VARIABLES,
  createBrowserConfigSource,
  generateSupabaseConfig,
  validatePublicSupabaseConfig,
};
