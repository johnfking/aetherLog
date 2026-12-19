use serde::Serialize;
use std::collections::BTreeMap;
#[derive(Clone, Default, Serialize, Debug)]
pub struct Slice {
    pub receiver: u8,
    pub freq_hz: Option<i64>,
    pub mode: Option<String>,
}
#[derive(Clone, Serialize, Debug)]
pub struct RadioState {
    pub status: String,
    pub endpoint: String,
    pub message: String,
    pub slices: BTreeMap<u8, Slice>,
}
impl Default for RadioState {
    fn default() -> Self {
        Self {
            status: "disconnected".into(),
            endpoint: "".into(),
            message: "".into(),
            slices: BTreeMap::new(),
        }
    }
}
pub fn apply(state: &mut RadioState, text: &str) {
    for cmd in text.split(';') {
        let Some((name, fields)) = cmd.trim().split_once(':') else {
            continue;
        };
        let f: Vec<&str> = fields.split(',').collect();
        let Some(rx) = f.first().and_then(|i| i.parse::<u8>().ok()) else {
            continue;
        };
        if rx > 7 {
            continue;
        }
        match name.to_ascii_lowercase().as_str() {
            "vfo" if f.len() == 3 && f[1] == "0" => {
                if let Ok(hz) = f[2].parse::<i64>() {
                    if hz > 0 {
                        let s = state.slices.entry(rx).or_insert(Slice {
                            receiver: rx,
                            ..Default::default()
                        });
                        s.freq_hz = Some(hz);
                    }
                }
            }
            "modulation" if f.len() == 2 => {
                let s = state.slices.entry(rx).or_insert(Slice {
                    receiver: rx,
                    ..Default::default()
                });
                s.mode = Some(f[1].to_ascii_uppercase());
            }
            "rx_enable" if f.len() == 2 && f[1] == "false" => {
                state.slices.remove(&rx);
            }
            _ => {}
        }
    }
}
pub fn band(hz: i64) -> &'static str {
    match hz {
        135_700..=137_800 => "2190m",
        472_000..=479_000 => "630m",
        1_800_000..=2_000_000 => "160m",
        3_500_000..=4_000_000 => "80m",
        5_000_000..=5_500_000 => "60m",
        7_000_000..=7_300_000 => "40m",
        10_100_000..=10_150_000 => "30m",
        14_000_000..=14_350_000 => "20m",
        18_068_000..=18_168_000 => "17m",
        21_000_000..=21_450_000 => "15m",
        24_890_000..=24_990_000 => "12m",
        28_000_000..=29_700_000 => "10m",
        50_000_000..=54_000_000 => "6m",
        144_000_000..=148_000_000 => "2m",
        420_000_000..=450_000_000 => "70cm",
        _ => "Other",
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tci_frames() {
        let mut s = RadioState::default();
        apply(&mut s,"protocol:ExpertSDR,2.1;vfo:0,0,14250000;vfo:0,1,14300000;modulation:0,USB;vfo:1,0,7074000;");
        assert_eq!(s.slices[&0].freq_hz, Some(14250000));
        assert_eq!(s.slices[&0].mode.as_deref(), Some("USB"));
        assert_eq!(s.slices[&1].freq_hz, Some(7074000));
    }
}
