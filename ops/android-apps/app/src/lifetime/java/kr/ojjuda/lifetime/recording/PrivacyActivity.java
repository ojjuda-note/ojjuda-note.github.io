package kr.ojjuda.lifetime.recording;
import android.app.Activity;
import android.os.Bundle;
import android.widget.*;

public final class PrivacyActivity extends Activity {
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        ScrollView pane=new ScrollView(this);
        TextView body=new TextView(this);int px=(int)(getResources().getDisplayMetrics().density*24);
        body.setPadding(px,px*2,px,px*2);body.setTextSize(17);body.setLineSpacing(3,1.18f);
        body.setText("수명시계  ·  기록과 개인정보\n\n"+
            "걸음 불러오기\n연결을 선택하면 헬스 커넥트의 최근 14일 걸음 합계만 읽어요. 다른 앱에 쓰거나 서버로 전송하지 않아요. 앱을 열거나 새로고침할 때 읽으며, 연결을 해제하면 불러온 값을 지워요. 읽기 권한은 헬스 커넥트에서 철회할 수 있어요.\n\n"+
            "직접 측정\n자동 만보기를 허용하면 신체 활동 센서로 걸음을 세고 재부팅 후 다시 시작해요. 다른 앱을 사용하거나 화면을 꺼도 계속됩니다. 알림에서 일시중지하거나 휴대폰 설정에서 권한을 철회할 수 있어요. 경로 자동 기록을 허용하면 앱을 열 때마다 정확한 위치와 시각을 기록해요. 화면이 꺼져도 계속되며 알림에서 경로를 중지하면 자동 기록도 꺼져요.\n\n"+
            "자동 수면 측정\n동의하면 Google Play 서비스의 움직임·밝기 기반 수면 추정 시각을 기기에 암호화해 저장해요. 최근 90일 기록을 표시하고 활동 기록 삭제 시 지워요. 만보기 실행 중에는 미디어 재생 여부를 확인하고, 재생이 감지되지 않을 때 반복된 잠금 해제와 실제 걸음이 감지된 분을 기기에서 암호화해 수면 추정에 반영해요. 최근 48시간만 사용하고 자동 측정을 끄면 보정 자료를 지워요. 앱 이름과 화면 내용, 마이크와 위치는 사용하지 않아요.\n\n워치 수면 연동\n별도 허용 시 헬스 커넥트에서 최근 14일의 수면과 깨어 있던 구간을 읽어 표시해요. 연결을 해제해도 원본은 남아요.\n\n걸음 거리\n만보기와 경로 기록이 모두 켜져 있으면 위치 오차가 작은 걷기 구간으로 한 걸음 거리를 추정해요. 활동 기록을 삭제하면 기본값 70cm로 돌아가요.\n\n보관과 삭제\n직접 측정한 활동은 이 휴대폰에 암호화해 보관하고 수명시계 화면에서 보여줘요. 활동 기록 화면에서 날짜별 경로 또는 기기 활동 기록 전체를 지울 수 있어요. 직접 입력한 브라우저 일지는 별도예요. 일반 지도를 선택할 때만 지도 이미지 요청에 따라 해당 영역과 IP가 OpenStreetMap에 전달됩니다.\n\n"+
            "진단 또는 치료 목적의 의료기기가 아닙니다. 건강 문제는 의료 전문가와 상담하세요.");
        pane.addView(body);setContentView(pane);
    }
}
