# F11 — lỗi khởi động do instance cũ giữ data-dir lock

Git Bash đã chạy được Python qua `sh run.sh`; lỗi không liên quan requirements.txt. Service kiểm thử trước đó PID 15768, parent launcher 11852, đang nghe port 8099 và giữ OS lock của data/service. Đã xác nhận không có job queued/running rồi dừng đúng process kiểm thử; không xóa lock file hoặc dữ liệu.

Code giữ nguyên exclusive lock; thêm StoreLockedError và thông báo CLI gọn với hướng xử lý, exit 2, không traceback. Nếu chưa có instance thì kiểm permissions; không tự kill process của người dùng hoặc bỏ khóa. [Hướng dẫn chạy và troubleshooting](../13-running-service.md).

Đã kiểm bằng subprocess trong data-dir tạm: instance đầu khởi động/health OK; instance thứ hai cùng data-dir thoát 2 với thông báo rõ và không traceback. Đã dừng process kiểm thử tạm, 35 unit tests đạt. `sh run.sh` vẫn cần shell/Python hợp lệ; chưa chứng nhận chạy bằng Linux/WSL trong môi trường này.
