package com.openorchestrator.dto.request;

import com.openorchestrator.common.Strings;

/**
 * SLA sebuah antrean (PUT /api/queues/{name}/sla).
 *
 * @param slaMinutes     batas sebuah butir menunggu sampai selesai; null mematikan SLA antrean itu
 * @param riskSlaMinutes sesudah ini butirnya dianggap berisiko; boleh kosong
 * @param processName    proses yang mengerjakan antreannya, di folder yang sama
 */
public record QueueSlaRequest(Integer slaMinutes, Integer riskSlaMinutes, String processName) {

    public QueueSlaRequest {
        processName = Strings.trimToNull(processName);
    }
}
