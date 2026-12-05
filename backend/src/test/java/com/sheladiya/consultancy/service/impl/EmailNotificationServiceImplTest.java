package com.sheladiya.consultancy.service.impl;

import com.sheladiya.consultancy.entity.Consultation;
import com.sheladiya.consultancy.entity.ContactInquiry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class EmailNotificationServiceImplTest {

    @Test
    @DisplayName("Should POST contact inquiry to Resend API with trimmed Bearer key and expected JSON payload")
    void sendContactInquiryNotification_SendsValidResendRequest() {
        RestTemplate restTemplate = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.createServer(restTemplate);

        EmailNotificationServiceImpl service = new EmailNotificationServiceImpl(
                restTemplate,
                new MockEnvironment(),
                "  re_test_key_12345  \n",
                true
        );

        ContactInquiry inquiry = new ContactInquiry(
                "Harshil Sheladiya",
                "+91 9876543210",
                "harshil@example.com",
                "Corporate Consultancy",
                "Need advisory on corporate compliance and agreements.",
                true,
                LocalDateTime.of(2026, 12, 5, 12, 0)
        );
        inquiry.setId(42L);

        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer re_test_key_12345"))
                .andExpect(header("Content-Type", containsString("application/json")))
                .andExpect(jsonPath("$.from").value("onboarding@resend.dev"))
                .andExpect(jsonPath("$.to[0]").value("jeelsheladiya47@gmail.com"))
                .andExpect(jsonPath("$.subject").value(containsString("Harshil Sheladiya")))
                .andExpect(jsonPath("$.html").value(containsString("Need advisory on corporate compliance and agreements.")))
                .andRespond(withSuccess("{\"id\":\"email_123\"}", MediaType.APPLICATION_JSON));

        service.sendContactInquiryNotification(inquiry);

        server.verify();
        assertEquals("re_test_key_12345", service.resolveResendApiKey());
    }

    @Test
    @DisplayName("Should POST consultation booking to Resend API")
    void sendConsultationNotification_SendsValidResendRequest() {
        RestTemplate restTemplate = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.createServer(restTemplate);

        MockEnvironment env = new MockEnvironment().withProperty("RESEND_API_KEY", "re_env_key_999");
        EmailNotificationServiceImpl service = new EmailNotificationServiceImpl(
                restTemplate,
                env,
                null,
                true
        );

        Consultation consultation = new Consultation(
                "SC-2026-10001",
                "Adv. Rajesh Kumar",
                "+91 9822012345",
                "rajesh@example.com",
                "Legal Services",
                "in-person",
                LocalDate.of(2026, 12, 10),
                "Contract review meeting",
                true,
                LocalDateTime.of(2026, 12, 5, 12, 0)
        );
        consultation.setId(7L);

        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer re_env_key_999"))
                .andExpect(jsonPath("$.from").value("onboarding@resend.dev"))
                .andExpect(jsonPath("$.to[0]").value("jeelsheladiya47@gmail.com"))
                .andExpect(jsonPath("$.subject").value(containsString("SC-2026-10001")))
                .andExpect(jsonPath("$.html").value(containsString("Contract review meeting")))
                .andRespond(withSuccess("{\"id\":\"email_456\"}", MediaType.APPLICATION_JSON));

        service.sendConsultationNotification(consultation);

        server.verify();
    }

    @Test
    @DisplayName("Should throw clear exception when RESEND_API_KEY is missing and email is enabled")
    void sendContactInquiryNotification_MissingApiKey_ThrowsException() {
        EmailNotificationServiceImpl service = new EmailNotificationServiceImpl(
                new RestTemplate(),
                new MockEnvironment(),
                "   ",
                true
        );

        ContactInquiry inquiry = new ContactInquiry(
                "Test Client",
                "+91 9876543210",
                "test@example.com",
                "Legal Services",
                "Testing missing key behavior.",
                true,
                LocalDateTime.now()
        );
        inquiry.setId(1L);

        assertThrows(IllegalStateException.class, () -> service.sendContactInquiryNotification(inquiry));
    }

    @Test
    @DisplayName("Should NOT swallow Resend HTTP 4xx/5xx error")
    void sendContactInquiryNotification_ResendError_ThrowsException() {
        RestTemplate restTemplate = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.createServer(restTemplate);

        EmailNotificationServiceImpl service = new EmailNotificationServiceImpl(
                restTemplate,
                new MockEnvironment(),
                "re_invalid_key",
                true
        );

        ContactInquiry inquiry = new ContactInquiry(
                "Test Client",
                "+91 9876543210",
                "test@example.com",
                "Legal Services",
                "Testing error propagation behavior.",
                true,
                LocalDateTime.now()
        );
        inquiry.setId(2L);

        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"message\":\"API key is invalid\"}"));

        assertThrows(IllegalStateException.class, () -> service.sendContactInquiryNotification(inquiry));
        server.verify();
    }
}
