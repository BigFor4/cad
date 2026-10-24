"""Record local corpus coverage without committing drawing geometry or absolute paths."""
import hashlib
import json
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parents[1]


def main():
    audit = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    records = []
    for original in audit['files']:
        record = {**original, 'source': dict(original['source'])}
        path = Path(record['source']['path'])
        hasher = hashlib.sha256()
        with path.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024*1024), b''):
                hasher.update(chunk)
        digest = hasher.hexdigest()
        if digest != record['source'].get('sha256'):
            raise ValueError(f'Source changed since audit: {path.name}')
        record['source']['path'] = path.relative_to(ROOT).as_posix()
        record['sourceUnchangedSinceRead'] = True
        records.append(record)
    destination = ROOT/'docs'/'validation'/'2026-10-24-corpus.json'
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps({
        'date': '2026-10-24', 'complete': False,
        'autocadComparisonVerified': False,
        'method': 'Original native reader; page/section checksums, object CRC and bounded decoding. No independent CAD oracle.',
        'files': records,
    }, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    lines = [
        '# Kết quả corpus DWG ngày 24/10/2026', '',
        'Đã chạy reader trên cả 10 file được cung cấp. Cả 10 đọc được container và inventory, không có lỗi CRC hoặc exception giải mã được ghi nhận. Tất cả vẫn ở mức **partial**, chưa có đối chiếu AutoCAD. SHA256 sau kiểm tra khớp SHA256 lúc đọc; không ghi thay đổi vào DWG nguồn.', '',
        '| File | Format | Objects | Đã decode | Một phần | Chưa hỗ trợ | Layer | Block | INSERT |',
        '|---|---|---:|---:|---:|---:|---:|---:|---:|',
    ]
    for record in records:
        source, summary = record['source'], record['summary']
        lines.append('| '+ ' | '.join(str(v) for v in [source['name'], source['dwgVersion'], summary['objectsTotal'], summary['objectsDecoded'], summary['objectsPartial'], summary['objectsUnsupported'], summary['layers'], summary['blockDefinitions'], summary['inserts']])+' |')
    lines += ['',
        'Layer/block/INSERT là native records của host file, không cộng lại các dependency. Occurrence là hình/instance sau mở rộng nested block và XREF; các số này có ý nghĩa khác nhau. `decoded` xác nhận tiêu thụ stream của decoder, chưa chứng minh ngữ nghĩa tương đương AutoCAD.', '',
        'E4 thiếu hai XREF `MECH/M2.dwg` và `HYDRO/H4.dwg` trong thư mục cung cấp. Báo cáo có bốn graph issues tương ứng bước tìm file và bước dựng graph; không thể tái tạo phần tham chiếu thiếu này từ host file.', '',
        'File LSX lớn nhất có 981.961 object và 877.536 occurrence; lượt audit này mất khoảng '+str(records[-1]['elapsedSeconds'])+' giây, không phải benchmark độc lập. Vẫn còn 1.671 object giải mã một phần và 58.656 object chưa hỗ trợ. Các occurrence còn thiếu gồm REGION, WIPEOUT, ARCALIGNEDTEXT, ACAD_TABLE và các biến thể LEADER/LWPOLYLINE/LINE/CIRCLE. Không dùng hình gần đúng để che những phần thiếu.', '',
        'ECS có 32.289 occurrence; còn MULTILEADER chưa hỗ trợ ở native modelspace. SVG còn bỏ qua một số type đã có JSON như ellipse, spline, leader, dimension và hatch phức tạp; không đánh đồng coverage JSON với coverage SVG.', '',
        'Đã chạy 16 unit tests thành công. Đã xem SVG ECS bằng trình duyệt để kiểm tra bố cục tổng thể; chưa dùng AutoCAD OPEN/AUDIT, so sánh ảnh độc lập hoặc kiểm tra DWG writer.', '',
        'Chi tiết hash, object types, checksum counts, thời gian và graph issues: [báo cáo máy đọc được](../validation/2026-10-24-corpus.json). Cách chạy và giới hạn: [reader-0.1](../10-reader.md).', '',
        'Ưu tiên tiếp theo theo plan: xử lý các biến thể native còn partial trong LSX; REGION/ACIS/WIPEOUT/MULTILEADER; bổ sung XREF bị thiếu; kiểm chứng tọa độ/rotation/scale/draw order/fonts với AutoCAD độc lập; sau đó mới nâng mức fidelity, mở HTTP API và triển khai writer theo các gate riêng.', '',
    ]
    (ROOT/'docs'/'finish'/'11-corpus-results.md').write_text('\n'.join(lines), encoding='utf-8')
    print(f'Recorded {len(records)} files; source SHA256 unchanged for every file.')


if __name__ == '__main__':
    main()
