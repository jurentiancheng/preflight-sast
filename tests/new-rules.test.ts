import { describe, expect, it } from 'vitest';
import { PACKS } from '@core/packs';
import { scanText } from '@core/scanner';
import { classifySecretValue } from '@core/secret-patterns';
import { RULE_TITLES } from '@report/rule-titles';
import { RULE_TITLES_FOR_EXTENSION } from '@ext/rule-titles';

/** 只关心 ruleId 序列，便于断言「哪条规则报了」 */
function ids(file: string, text: string): string[] {
  return scanText(file, text).findings.map((f) => f.ruleId);
}

describe('committed-secret-file · 凭据文件入库', () => {
  it('.env 被扫描到（说明未被 .gitignore 挡住）即报', () => {
    expect(ids('.env', 'FOO=bar')).toContain('committed-secret-file');
  });

  it('私钥 / keystore / netrc 同样报', () => {
    expect(ids('deploy/server.pem', 'x')).toContain('committed-secret-file');
    expect(ids('keys/release.jks', 'x')).toContain('committed-secret-file');
    expect(ids('.netrc', 'machine x')).toContain('committed-secret-file');
  });

  it('模板文件与普通源码不报', () => {
    expect(ids('.env.example', 'OPENAI_API_KEY=your-key')).toEqual([]);
    expect(ids('src/app.ts', 'export const a = 1;')).toEqual([]);
  });
});

describe('tls-verify-disabled · 关闭 TLS 校验', () => {
  it('Node / Python / Go 三种写法', () => {
    expect(ids('src/http.ts', 'const agent = { rejectUnauthorized: false };')).toContain('tls-verify-disabled');
    expect(ids('scripts/fetch.py', 'requests.get(url, verify=False)')).toContain('tls-verify-disabled');
    expect(ids('main.go', 'tlsCfg := &tls.Config{InsecureSkipVerify: true}')).toContain('tls-verify-disabled');
  });

  it('注释与环境变量开关也覆盖', () => {
    expect(ids('src/env.ts', "process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';")).toContain('tls-verify-disabled');
  });

  it('注释掉的与正常开启校验不报', () => {
    expect(ids('src/http.ts', '// rejectUnauthorized: false')).toEqual([]);
    expect(ids('src/http.ts', 'const agent = { rejectUnauthorized: true };')).toEqual([]);
  });
});

describe('secret-in-logs · 凭据写入日志', () => {
  it('标识符 / 成员访问 / 模板串 / 对象简写', () => {
    expect(ids('src/a.ts', 'console.log(password);')).toContain('secret-in-logs');
    expect(ids('src/a.ts', 'logger.info(`token=${apiKey}`);')).toContain('secret-in-logs');
    expect(ids('src/a.ts', 'console.error(req.headers.authorization);')).toContain('secret-in-logs');
    expect(ids('src/a.ts', 'console.log({ token });')).toContain('secret-in-logs');
  });

  it('普通参数不报', () => {
    expect(ids('src/a.ts', 'console.log("user:", user.id);')).toEqual([]);
    expect(ids('src/a.ts', 'console.warn(config);')).toEqual([]);
  });
});

describe('weak-crypto · 弱加密与可预测随机', () => {
  it('Math.random 生成 Token / 验证码', () => {
    expect(ids('src/a.ts', 'const resetToken = Math.random().toString(36).slice(2);')).toContain('weak-crypto');
    expect(ids('src/a.ts', 'const payload = { verificationCode: Math.random() };')).toContain('weak-crypto');
  });

  it('缓存键等非凭据用途不报', () => {
    expect(ids('src/a.ts', 'const cacheKey = Math.random().toString(36);')).toEqual([]);
  });

  it('md5 用于口令、无 IV 的 createCipher', () => {
    expect(ids('src/a.ts', "const h = crypto.createHash('md5').update(password).digest('hex');")).toContain('weak-crypto');
    expect(ids('src/a.ts', "crypto.createCipher('aes192', key);")).toContain('weak-crypto');
  });

  it('md5 用于普通文件校验不报', () => {
    expect(ids('src/a.ts', "const h = crypto.createHash('md5').update(buf).digest('hex');")).toEqual([]);
  });
});

describe('sql-injection · SQL 注入', () => {
  it('模板串拼接变量', () => {
    expect(ids('src/db.ts', 'db.query(`SELECT * FROM users WHERE id = ${id}`);')).toContain('sql-injection');
  });

  it('字符串拼接变量', () => {
    expect(ids('src/db.ts', 'pool.query("SELECT * FROM t WHERE x = " + x);')).toContain('sql-injection');
  });

  it('*Unsafe 接口传变量', () => {
    expect(ids('src/db.ts', 'prisma.$queryRawUnsafe(sql);')).toContain('sql-injection');
  });

  it('参数化查询 / 常量拼接 / 同名的 querySelector 不报', () => {
    expect(ids('src/db.ts', 'db.query("SELECT * FROM users WHERE id = ?", [id]);')).toEqual([]);
    expect(ids('src/db.ts', 'db.query("SEL" + "ECT * FROM t");')).toEqual([]);
    expect(ids('src/db.ts', 'const el = document.querySelector(`.${cls}`);')).toEqual([]);
    expect(ids('src/db.ts', 'const sql = "SELECT 1"; db.query(sql);')).toEqual([]);
  });
});

describe('规则注册一致性', () => {
  it('每条规则都有中文名，且扩展与报告两处映射不漂移', () => {
    for (const pack of PACKS) {
      for (const rule of pack.rules) {
        expect(RULE_TITLES[rule.id], `报告侧缺少中文名：${rule.id}`).toBeTruthy();
        expect(RULE_TITLES_FOR_EXTENSION[rule.id], `扩展侧缺少中文名：${rule.id}`).toBe(RULE_TITLES[rule.id]);
      }
    }
    expect(RULE_TITLES['invalid-suppression']).toBe('无效抑制');
  });
});

describe('凭据特征库 · 国内云与 SaaS Token', () => {
  it('新增特征可识别（值用全 0 构造：匹配特征正则，但不携带真实密钥形态）', () => {
    expect(classifySecretValue('LTAI0000000000000000')).toBe('阿里云 AccessKey');
    expect(classifySecretValue('AKID0000000000000000000')).toBe('腾讯云 SecretId');
    expect(classifySecretValue('bce-v3/ALTAK-0000000000/0000000000')).toBe('百度云 API Key');
  });

  it('相似但过短的串不误报', () => {
    expect(classifySecretValue('LTAI5tAb')).toBeNull();
    expect(classifySecretValue('AKID')).toBeNull();
  });
});
