use crate::Qso;
use std::collections::HashMap;
fn record(m: &HashMap<String, String>) -> Result<Qso, String> {
    let get = |k: &str| m.get(k).cloned().unwrap_or_default();
    let d = get("QSO_DATE");
    let mut t = get("TIME_ON");
    if t.len() == 4 {
        t.push_str("00")
    }
    if d.len() != 8
        || t.len() != 6
        || !d.bytes().all(|b| b.is_ascii_digit())
        || !t.bytes().all(|b| b.is_ascii_digit())
    {
        return Err("ADIF record missing valid QSO_DATE or TIME_ON".into());
    }
    let freq = get("FREQ")
        .parse::<f64>()
        .map_err(|_| "ADIF record must contain FREQ in MHz".to_string())?;
    if !freq.is_finite() || freq <= 0.0 {
        return Err("Invalid ADIF frequency".into());
    }
    let sub = get("SUBMODE");
    let mode = if sub.is_empty() { get("MODE") } else { sub };
    Ok(Qso {
        id: None,
        call: get("CALL"),
        utc: format!(
            "{}-{}-{}T{}:{}:{}",
            &d[..4],
            &d[4..6],
            &d[6..],
            &t[..2],
            &t[2..4],
            &t[4..]
        ),
        freq_hz: (freq * 1e6).round() as i64,
        band: get("BAND"),
        mode,
        rst_sent: get("RST_SENT"),
        rst_received: get("RST_RCVD"),
        name: get("NAME"),
        grid: get("GRIDSQUARE"),
        notes: get("COMMENT"),
    })
}
pub fn parse(text: &str) -> Result<Vec<Qso>, String> {
    let mut pos = 0;
    let mut fields = HashMap::new();
    let mut records = Vec::new();
    while let Some(start) = text[pos..].find('<') {
        let start = pos + start;
        let end = text[start..]
            .find('>')
            .map(|x| start + x)
            .ok_or("Unterminated ADIF tag")?;
        let parts: Vec<&str> = text[start + 1..end].split(':').collect();
        let key = parts[0].to_ascii_uppercase();
        pos = end + 1;
        if key == "EOH" {
            fields.clear();
            continue;
        }
        if key == "EOR" {
            records.push(record(&fields)?);
            fields.clear();
            continue;
        }
        if parts.len() < 2 {
            continue;
        }
        let len = parts[1]
            .parse::<usize>()
            .map_err(|_| "Invalid ADIF field length")?;
        // ADIF length is characters, not the UTF-8 byte representation.
        let stop = if len == 0 {
            pos
        } else {
            text[pos..]
                .char_indices()
                .nth(len)
                .map(|(i, _)| pos + i)
                .unwrap_or(text.len())
        };
        if text[pos..stop].chars().count() != len {
            return Err("Truncated ADIF field".into());
        }
        fields.insert(key, text[pos..stop].to_string());
        pos = stop;
    }
    if !fields.is_empty() {
        return Err("ADIF record missing EOR".into());
    }
    Ok(records)
}
pub fn encode(qsos: &[Qso]) -> String {
    let mut out =
        String::from("AetherLog export\n<ADIF_VER:5>3.1.4 <PROGRAMID:9>AetherLog <EOH>\n");
    fn field(out: &mut String, k: &str, v: &str) {
        if !v.is_empty() {
            out.push_str(&format!("<{k}:{}>{v} ", v.chars().count()));
        }
    }
    for q in qsos {
        let date = q.utc.get(..10).unwrap_or("").replace('-', "");
        let time = q.utc.get(11..19).unwrap_or("").replace(':', "");
        let freq = format!("{:.6}", q.freq_hz as f64 / 1e6);
        let parent = match q.mode.as_str() {
            "USB" | "LSB" => "SSB",
            "FT8" | "FT4" | "JS8" => "MFSK",
            "DIGU" | "DIGL" => "DATA",
            m => m,
        };
        for (k, v) in [
            ("CALL", q.call.as_str()),
            ("QSO_DATE", &date),
            ("TIME_ON", &time),
            ("FREQ", &freq),
            ("BAND", if q.band == "Other" { "" } else { &q.band }),
            ("MODE", parent),
            ("RST_SENT", &q.rst_sent),
            ("RST_RCVD", &q.rst_received),
            ("NAME", &q.name),
            ("GRIDSQUARE", &q.grid),
            ("COMMENT", &q.notes),
        ] {
            field(&mut out, k, v);
        }
        if parent != q.mode && parent != "DATA" {
            field(&mut out, "SUBMODE", &q.mode);
        }
        out.push_str("<EOR>\n");
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn test_fields() {
        let q=parse("<CALL:5>W1ABC<QSO_DATE:8>20261218<TIME_ON:4>1200<FREQ:6>14.074<MODE:4>MFSK<SUBMODE:3>FT8<COMMENT:5><EOR><EOR>").unwrap();
        assert_eq!(q[0].notes, "<EOR>");
        assert_eq!(q[0].mode, "FT8");
        assert_eq!(parse(&encode(&q)).unwrap()[0].call, "W1ABC");
    }
}
