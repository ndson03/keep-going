import { addDays, PLAN_DAY, START, weekStart, type Plan, type Task } from "./study-plan";

export const roadmap = [
  ["Java Core & môi trường", "Xem JDK, Maven/Gradle, cấu trúc repo và chạy backend local|OOP, interface, abstract class và composition|Collections, equals và hashCode|Generics, Lambda, Stream và Optional|Exception, log và tự kiểm tra Java", "Kiểm tra JDK và công cụ build|Ôn OOP qua ví dụ Java nhỏ|Ôn List, Set và Map|Ôn Stream, Optional và xử lý ngoại lệ|Viết nháp CV và phần giới thiệu"],
  ["Spring Core & Spring Boot", "IoC và DI qua một Service quen thuộc|Bean và constructor injection|Profiles, cấu hình và auto-configuration|Spring MVC và vòng đời request|Theo một request bằng debugger, ghi lại luồng", "Vẽ mối quan hệ giữa các lớp|Giải thích DI bằng ví dụ của mình|So sánh cấu hình local và môi trường khác|Vẽ luồng request từ FE đến Controller|Kể lại một đóng góp thực tế cho CV"],
  ["REST API", "Route, HTTP method và status code|Request DTO và response DTO|Validation đầu vào|Xử lý lỗi tập trung|So sánh một API GET và POST trong repo", "Phác thảo hợp đồng API cho tính năng quen thuộc|Ôn cấu trúc dữ liệu và phân trang|Liệt kê trường hợp input hợp lệ và lỗi|So sánh 400, 401, 403, 404 và 409|Tập trình bày luồng API và hoàn thiện CV"],
  ["SQL & thiết kế dữ liệu", "Đọc schema của một tính năng|Quan hệ bảng và JOIN|Lọc, nhóm và phân trang|Đối chiếu query với repository|Lần từ API xuống DB", "Dựng DB lab và vẽ ERD|Viết INNER JOIN và LEFT JOIN|Viết GROUP BY và HAVING|Thử subquery và CTE|Tổng kết lab và bắt đầu nộp hồ sơ"],
  ["Hiệu năng SQL", "Xem một truy vấn lọc và phân trang|Đọc query plan của dữ liệu dev nếu có|Xem index đơn và index ghép|Kiểm tra cách sắp xếp và phân trang|Giải thích trade-off của index", "Tạo dữ liệu giả cho lab|Đọc EXPLAIN ANALYZE|So sánh plan trước và sau khi thêm index|Thử offset và keyset pagination|Ghi lại điều kiện truy vấn nào dùng index"],
  ["JPA & Hibernate", "Entity mapping và khóa ngoại|Lazy loading và quan hệ bảng|Repository, JPQL và native query|Tìm nguyên nhân của N+1|DTO projection và Pageable", "Tạo app lab nhỏ trên schema đã có|Ánh xạ hai entity có quan hệ|Viết query để lấy dữ liệu cho một màn hình|Quan sát số câu query và chỉnh cách fetch|Hoàn thiện một API danh sách có phân trang"],
  ["Transaction & đồng thời", "Đọc một luồng ghi có @Transactional|Xem rollback và ranh giới transaction|Ôn isolation và cập nhật đồng thời|Đọc optimistic và pessimistic locking|Giải thích vì sao transaction đặt ở Service", "Thử BEGIN, COMMIT và ROLLBACK|Mô phỏng thất bại giữa hai bước ghi|Dùng hai session DB quan sát cập nhật|Mô phỏng giới hạn số lượng với DB lab|Ôn tình huống transaction và lựa chọn cách khóa"],
  ["Spring Security", "Đọc SecurityFilterChain của API quen thuộc|Xem cách nhận diện người dùng|Đối chiếu role và quyền theo tài nguyên|Ôn CORS, CSRF và password hashing|Vẽ luồng xác thực theo cách dự án thực sự dùng", "Vẽ cookie session hoặc bearer token|Ôn JWT, chữ ký và hạn dùng|Phác ma trận quyền theo tài nguyên|Ôn khác biệt giữa 401 và 403|Tập giải thích luồng đăng nhập"],
  ["Testing & dự phòng", "Xem cấu trúc test trong repo|Phân biệt unit và integration test|Xem cách mock dependency|Đọc ví dụ kiểm tra controller|Ghi lại ca kiểm thử quan trọng nhất", "Viết unit test cho Service lab|Thử test với dependency giả|Kiểm tra validation ở Controller|Ôn transaction hoặc bù bài nếu nghỉ|Tổng kết Java, Spring và SQL"],
  ["Redis & caching", "Tìm trường hợp dự án dùng Redis nếu có|Ôn key, data type và TTL|Đọc cache-aside và invalidation|Xem dữ liệu cũ và cache stampede|Giải thích khi truy vấn DB trực tiếp phù hợp hơn", "Chạy Redis local|Thực hành GET, SET và TTL|Cache một đọc dữ liệu lab|Thử cập nhật DB rồi xóa cache key|Vẽ luồng đọc khi cache hit và miss"],
  ["Kafka & xử lý bất đồng bộ", "So sánh REST và hàng đợi|Ôn topic, partition và offset|Xem consumer group và message key|Ôn xử lý trùng và retry|Chọn khi nào bài toán cần Kafka", "Vẽ một luồng gửi thông báo|Gửi và nhận event ở local nếu đủ thời gian|Thử hai consumer hoặc mô phỏng bằng sơ đồ|Phác cách xử lý một event bị nhận lại|Ôn Redis và Kafka theo câu hỏi phỏng vấn"],
  ["Docker & Linux", "Đọc Dockerfile và base image|Xem multi-stage build|Đọc network, volume và healthcheck|Ôn port, process và log|Xem cách truyền biến môi trường", "Đóng gói Spring Boot lab thành image|Thử tách bước build và runtime|Chạy app và DB bằng Docker Compose|Tìm lỗi cấu hình bằng log|Ghi lệnh chạy lab vào README"],
  ["CI/CD & triển khai", "Đọc pipeline build và test|Phác đường đi qua reverse proxy|Xem biến môi trường và quyền truy cập|Ôn HTTPS, healthcheck và rollback|Tóm tắt cách release bản mới", "Thêm workflow build cho lab|Thử reverse proxy local|Kiểm tra cấu hình môi trường và log|Deploy demo nếu cần hoặc giữ bản chạy local|Tổng kết quy trình từ commit đến release"],
  ["System Design & Frontend", "Vẽ kiến trúc feature từ FE đến DB|So sánh transaction, cache và queue|Ôn HTTP, DNS, TLS và log|Ôn React rendering và hooks|Ôn Next.js caching, rendering và hydration", "Thiết kế luồng đặt hàng nhỏ|Trình bày lựa chọn và đánh đổi|Mock interview Java, SQL và Spring|Luyện giải thích một bug Frontend|Chỉnh CV theo JD mục tiêu"],
  ["Phỏng vấn & ứng tuyển", "Ôn chủ đề còn yếu nhất|Xem lại luồng API đã phân tích|Ôn thành tích và phần mình trực tiếp làm|Tập giải thích quyết định kỹ thuật|Chuẩn bị bàn giao", "Nộp hồ sơ theo JD|Phỏng vấn thử kỹ thuật|Tập kể một câu chuyện xử lý bug|Ôn câu hỏi từ các buổi phỏng vấn|Cập nhật danh sách hồ sơ và lịch theo dõi"],
  ["Dự phòng & bước tiếp theo", "Ôn theo lịch phỏng vấn|Tổng kết câu hỏi hay gặp|Hoàn tất bàn giao", "Theo dõi hồ sơ và phỏng vấn|Tổng duyệt CV và phần giới thiệu|Đánh giá offer nếu có và lên kế hoạch tiếp theo"],
];

const english = [
  "Giới thiệu bản thân và kinh nghiệm React/Next.js",
  "Giải thích khái niệm kỹ thuật vừa học bằng câu ngắn",
  "Ghi âm phần trình bày một luồng kỹ thuật trong 90 giây",
  "Kể một bug hoặc một quyết định kỹ thuật",
  "Nghe lại bản ghi và trả lời lại một câu khó",
];
const career = [
  "Luyện một bài DSA với Java", "Ôn JavaScript hoặc TypeScript",
  "Ôn một câu Java hoặc SQL hay gặp", "Ôn React hoặc Next.js",
  "Cập nhật CV, JD hoặc trạng thái ứng tuyển",
];

const opening = [
  ["Chạy backend local. Ôn JDK, Maven/Gradle, cấu trúc repo, OOP và interface.", "Kiểm tra JDK và công cụ build. Ôn OOP qua một ví dụ Java nhỏ."],
  ["Ôn Collections và equals/hashCode qua code dự án.", "Dùng List, Set và Map để xử lý một tập dữ liệu nhỏ."],
  ["Ôn Generics, Lambda và Stream qua code dự án.", "Thử lọc và biến đổi dữ liệu bằng Stream."],
  ["Ôn Optional, exception và log. Theo một luồng backend đơn giản bằng debugger.", "Tự kiểm tra Java Core và viết nháp phần giới thiệu trong CV."],
];

function seedTasks(legacy: boolean): Task[] {
  const tasks: Task[] = [];
  roadmap.forEach(([, work, home], week) => {
    const homeDays = home.split("|");
    work.split("|").forEach((title, day) => {
      const date = addDays(weekStart(START), week * 7 + day);
      if (!legacy && date === PLAN_DAY) {
        tasks.push(
          { id: `${date}-work`, date, title: "Chốt lộ trình Java Spring Boot và chuẩn bị danh sách việc cho ngày đầu.", slot: "work", minutes: 30, done: false },
          { id: `${date}-home`, date, title: "Chọn khung giờ học, xem lịch tuần đầu và ghi lại mục tiêu ứng tuyển.", slot: "home", minutes: 25, done: false },
        );
        return;
      }
      const kickoff = !legacy && week === 0 ? opening[day - 1] : undefined;
      const items = [
        ["work", kickoff?.[0] ?? title, 120],
        ["home", kickoff?.[1] ?? homeDays[day], 80],
        ["english", kickoff && day === 1 ? english[0] : english[day], 20],
        ["career", career[day], 20],
      ] as const;
      for (const [slot, name, minutes] of items) {
        tasks.push({ id: `${date}-${slot}`, date, title: name, slot, minutes, done: false });
      }
    });
  });
  return tasks;
}

export function initialPlan(): Plan {
  return { tasks: seedTasks(false), logs: {}, startDate: START };
}

export function updatePlanStart(plan: Plan): Plan {
  if (plan.startDate === START) return plan;
  const oldTasks = new Map(seedTasks(true).map((task) => [task.id, task]));
  const newTasks = new Map(seedTasks(false).map((task) => [task.id, task]));
  const tasks = plan.tasks.flatMap((task) => {
    const old = oldTasks.get(task.id);
    if (!old || task.done || task.date !== old.date || task.slot !== old.slot
      || task.title !== old.title || task.minutes !== old.minutes) return [task];
    const replacement = newTasks.get(task.id);
    return replacement ? [replacement] : [];
  });
  return { ...plan, tasks, startDate: START };
}
