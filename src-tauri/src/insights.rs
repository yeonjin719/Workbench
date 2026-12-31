use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

fn numstat(d: &Path, range: &[&str]) -> Result<Value> {
    let mut args = vec![
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--numstat",
        "-z",
    ];
    args.extend_from_slice(range);
    args.push("--");
    let mut files = json!({});
    for row in git(d, &args)?.split_terminator('\0') {
        let mut fields = row.splitn(3, '\t');
        let add = fields.next().and_then(|x| x.parse::<u64>().ok());
        let del = fields.next().and_then(|x| x.parse::<u64>().ok());
        let path = fields.next().ok_or("Git 변경 통계 형식 오류")?;
        files[path] = json!([add, del]);
    }
    Ok(files)
}
pub fn stats(d: &Path, base: &str, end: &str) -> Result<Value> {
    if !base.is_empty() {
        return Ok(json!({"branch":numstat(d,&[&rev(d,base)?,&rev(d,end)?])?}));
    }
    let mut work = numstat(d, &[])?;
    let mut budget = 16_000_000;
    for path in
        git(d, &["ls-files", "--others", "--exclude-standard", "-z"])?.split_terminator('\0')
    {
        let Ok(p) = file(d, path) else { continue };
        let Ok(m) = p.metadata() else { continue };
        if !m.is_file() || m.len() > budget {
            continue;
        }
        budget -= m.len();
        let data = fs::read(p).map_err(err)?;
        work[path] = if data.iter().take(8000).any(|b| *b == 0) {
            json!([null, null])
        } else {
            json!([data.split_inclusive(|b| *b == b'\n').count(), 0])
        };
    }
    let staged = numstat(d, &["--cached"])?;
    // A path modified twice must only count once against HEAD.
    let net = if staged
        .as_object()
        .unwrap()
        .keys()
        .any(|key| !work[key].is_null())
    {
        if rev(d, "HEAD").is_ok() {
            numstat(d, &["HEAD"])?
        } else {
            work.clone()
        }
    } else {
        Value::Null
    };
    Ok(json!({"work":work,"staged":staged,"net":net}))
}
pub fn image(d: &Path, f: &str, base: &str, source: &str) -> Result<String> {
    let ext = f.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "jpeg",
        "png" | "gif" | "webp" | "avif" | "bmp" | "ico" => &ext,
        _ => return Err("지원하지 않는 이미지입니다".into()),
    };
    let bytes = match source {
        "disk" => {
            let p = file(d, f)?;
            let m = p.metadata().map_err(err)?;
            if !m.is_file() || m.len() > 4_000_000 {
                return Err("4MB 이하 이미지만 지원합니다".into());
            }
            fs::read(p).map_err(err)?
        }
        "content"
            if matches!(base.len(), 40 | 64) && base.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            if base.bytes().all(|b| b == b'0') {
                return Ok(String::new());
            }
            run_bytes(d, "/usr/bin/git", &["cat-file", "blob", base])?
        }
        "blob" => {
            let id = if base.is_empty() {
                String::new()
            } else {
                rev(d, base)?
            };
            run_bytes(
                d,
                "/usr/bin/git",
                &["cat-file", "blob", &format!("{id}:{f}")],
            )?
        }
        _ => return Err("이미지 비교 기준 오류".into()),
    };
    Ok(format!(
        "data:image/{mime};base64,{}",
        STANDARD.encode(bytes)
    ))
}
pub fn blame(d: &Path, f: &str, base: &str, line: &str) -> Result<Value> {
    let n = line.parse::<u32>().map_err(err)?;
    let range = format!("{n},{n}");
    let mut args = vec!["blame", "--porcelain", "-L", &range];
    let sha;
    if base.is_empty() {
        file(d, f)?;
    } else {
        sha = rev(d, base)?;
        args.push(&sha);
    }
    args.extend(["--", f]);
    let out = git(d, &args)?;
    let field = |k: &str| out.lines().find_map(|s| s.strip_prefix(k)).unwrap_or("");
    Ok(
        json!({"sha":out.split_whitespace().next(),"author":field("author "),"time":field("author-time "),"summary":field("summary ")}),
    )
}
